// A minimal Chrome DevTools Protocol client over Chrome's --remote-debugging-pipe (file
// descriptors 3 and 4): no port is opened. Messages are JSON, each followed by a NUL byte.

export class CdpPipe {
  /**
   * @param {import("node:stream").Writable} toChrome  Chrome reads commands here (its fd 3)
   * @param {import("node:stream").Readable} fromChrome Chrome writes replies and events here (its fd 4)
   */
  constructor(toChrome, fromChrome) {
    this.toChrome = toChrome;
    this.nextId = 1;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void, method: string}>} */
    this.pending = new Map();
    /** @type {Set<(msg: any) => void>} */
    this.listeners = new Set();
    this.closed = false;
    let buffered = Buffer.alloc(0);
    fromChrome.on("data", (chunk) => {
      buffered = buffered.length ? Buffer.concat([buffered, chunk]) : chunk;
      for (;;) {
        const end = buffered.indexOf(0);
        if (end < 0) break;
        const text = buffered.subarray(0, end).toString("utf8");
        buffered = buffered.subarray(end + 1);
        this.onMessage(text);
      }
    });
    const onClose = () => {
      this.closed = true;
      for (const p of this.pending.values()) p.reject(new Error(`Chrome closed the DevTools pipe during ${p.method}`));
      this.pending.clear();
    };
    fromChrome.on("close", onClose);
    fromChrome.on("error", onClose);
    toChrome.on("error", onClose);
  }

  onMessage(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (typeof msg.id === "number") {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}${msg.error.data ? ` (${msg.error.data})` : ""}`));
      else p.resolve(msg.result);
      return;
    }
    for (const fn of this.listeners) fn(msg);
  }

  /** Sends a command (to the browser, or to an attached page when `sessionId` is given). */
  send(method, params = {}, sessionId = undefined) {
    if (this.closed) return Promise.reject(new Error(`DevTools pipe closed (${method})`));
    const id = this.nextId++;
    const msg = { id, method, params, ...(sessionId ? { sessionId } : {}) };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.toChrome.write(JSON.stringify(msg) + "\0");
    });
  }

  /** Calls `fn` for every event; returns a function that stops it. */
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

/** One page: attach, enable the console, and evaluate expressions that may return promises. */
export class CdpPage {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
  }

  static async open(cdp, url) {
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new CdpPage(cdp, sessionId);
    page.targetId = targetId;
    await page.send("Runtime.enable");
    await page.send("Log.enable");
    await page.send("Page.enable");
    await page.send("Page.navigate", { url });
    return page;
  }

  send(method, params = {}) {
    return this.cdp.send(method, params, this.sessionId);
  }

  /** Console messages, exceptions and log entries of this page, as text lines. */
  onLog(fn) {
    return this.cdp.on((msg) => {
      if (msg.sessionId !== this.sessionId) return;
      if (msg.method === "Runtime.consoleAPICalled") {
        const text = (msg.params.args ?? []).map((a) => (a.value !== undefined ? String(a.value) : a.description ?? a.type)).join(" ");
        fn(`console.${msg.params.type}: ${text}`);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        fn(`exception: ${d.exception?.description ?? d.text}`);
      } else if (msg.method === "Log.entryAdded") {
        fn(`log.${msg.params.entry.level}: ${msg.params.entry.text}${msg.params.entry.url ? ` (${msg.params.entry.url})` : ""}`);
      }
    });
  }

  /** Evaluates `expression` in the page, awaiting a promise, and returns its JSON value; page exceptions become errors. */
  async evaluate(expression, timeoutMs = 120_000) {
    const run = this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: false });
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`page did not answer within ${timeoutMs} ms: ${expression.slice(0, 120)}`)), timeoutMs);
    });
    try {
      const r = await Promise.race([run, timeout]);
      if (r.exceptionDetails) {
        const d = r.exceptionDetails;
        throw new Error(`in the page: ${d.exception?.description ?? d.text}`);
      }
      return r.result.value;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Calls window.__frame.offline[name](arg) in the page. */
  call(name, arg, timeoutMs) {
    const a = arg === undefined ? "" : JSON.stringify(arg);
    return this.evaluate(`window.__frame.offline.${name}(${a})`, timeoutMs);
  }
}
