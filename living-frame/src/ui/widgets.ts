/** Tiny DOM helpers for the control panel: plain elements, labelled controls, no framework. */

type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], "style">>;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

export function button(text: string, onClick: () => void, opts: { primary?: boolean; kbd?: string; title?: string } = {}): { button: HTMLButtonElement; label: HTMLSpanElement } {
  const label = el("span", { textContent: text });
  const b = el("button", { type: "button", className: opts.primary ? "btn primary" : "btn" }, label);
  if (opts.title) b.title = opts.title;
  if (opts.kbd) {
    b.append(el("kbd", { textContent: opts.kbd }));
    b.setAttribute("aria-keyshortcuts", opts.kbd.replace("⇧", "Shift+"));
  }
  b.addEventListener("click", () => onClick());
  return { button: b, label };
}

/** A row of mutually exclusive buttons (radio behaviour, aria-pressed). */
export function segmented(ariaLabel: string, options: readonly (readonly [string, string])[], onChange: (value: string) => void): { el: HTMLElement; set(value: string): void } {
  const group = el("div", { className: "segmented" });
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", ariaLabel);
  const buttons = options.map(([value, text]) => {
    const b = el("button", { type: "button", textContent: text });
    b.dataset["value"] = value;
    b.addEventListener("click", () => onChange(value));
    group.append(b);
    return b;
  });
  return {
    el: group,
    set(value) {
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset["value"] === value));
    },
  };
}

let ids = 0;

export function select(id: string, options: readonly (readonly [string, string])[], onChange: (value: string) => void): HTMLSelectElement {
  const s = el("select", { id: `ctl-${id}` });
  for (const [value, text] of options) s.append(new Option(text, value));
  s.addEventListener("change", () => onChange(s.value));
  return s;
}

export function toggle(id: string, title: string, onChange: (on: boolean) => void): { el: HTMLElement; set(on: boolean): void } {
  const input = el("input", { type: "checkbox", id: `ctl-${id}`, title });
  input.addEventListener("change", () => onChange(input.checked));
  const wrap = el("span", { className: "switch" }, input);
  return {
    el: wrap,
    set(on) {
      input.checked = on;
    },
  };
}

/** Labelled range slider with a numeric readout; sync() pulls the current value unless the user is dragging it. */
export function slider(label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, fmt: (v: number) => string, kbd?: string): { el: HTMLElement; sync(): void } {
  const id = `ctl-slider-${++ids}`;
  const input = el("input", { type: "range", id, min: String(min), max: String(max), step: String(step) });
  const out = el("output", { className: "num" });
  out.htmlFor.add(id);
  const l = el("label", { htmlFor: id, className: "row-label", textContent: label });
  if (kbd) l.append(el("kbd", { textContent: kbd }));
  input.addEventListener("input", () => {
    set(Number(input.value));
    out.textContent = fmt(get());
  });
  const sync = (): void => {
    const v = get();
    if (document.activeElement !== input) input.value = String(v);
    out.textContent = fmt(v);
  };
  sync();
  return { el: el("div", { className: "slider" }, el("div", { className: "slider-head" }, l, out), input), sync };
}

export interface Stat {
  set(text: string, cls?: string): void;
}

/** A two-column list of named readouts. */
export function stats<N extends string>(parent: HTMLElement, names: readonly N[]): Record<N, Stat> {
  const dl = el("dl", { className: "stats" });
  const out = {} as Record<N, Stat>;
  for (const name of names) {
    const dd = el("dd");
    dl.append(el("dt", { textContent: name }), dd);
    out[name] = {
      set(text, cls = "") {
        if (dd.textContent !== text) dd.textContent = text;
        if (dd.className !== cls) dd.className = cls;
      },
    };
  }
  parent.append(dl);
  return out;
}

const STORE_KEY = "living-frame.sections";

function readOpen(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** A collapsible section whose open state is remembered in this browser. Returns its body. */
export function section(root: HTMLElement, key: string, title: string, openByDefault: boolean): HTMLElement {
  const bodyId = `sec-${key}`;
  const head = el("button", { type: "button", className: "sec-head" }, el("span", { textContent: title }), el("span", { className: "chev" }));
  head.setAttribute("aria-controls", bodyId);
  const body = el("div", { className: "sec-body", id: bodyId });
  const sec = el("section", { className: "sec" }, el("h2", {}, head), body);
  const setOpen = (open: boolean): void => {
    head.setAttribute("aria-expanded", String(open));
    body.hidden = !open;
  };
  setOpen(readOpen()[key] ?? openByDefault);
  head.addEventListener("click", () => {
    const open = head.getAttribute("aria-expanded") !== "true";
    setOpen(open);
    try {
      const all = readOpen();
      all[key] = open;
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch {
      // Storage unavailable (private window): the section simply does not remember.
    }
  });
  root.append(sec);
  return body;
}
