import "./panel.css";
import { CAT3_HOLDER_RANGE, CAT_HEIGHT_RANGE, INLINE_VIEWS, NETWORK_CAMERA_FOV_DEG, URL_PARAMS, VIEW_PRESET_IDS, findViewPreset, type Backdrop, type InlineViewName, type LightingPreset } from "../config";
import type { SensorSource } from "../viewer/senses";
import type { FeedLike } from "../viewer/whep";
import { ACTIONS, MOODS, TEST_EVENT_TYPES, type ActionId, type MoodId } from "../contract";
import { CatHost } from "../cat/host";
import { KEY_HELP, statusLine } from "../debug";
import { directorModeLabel } from "../director/validate";
import type { FrameApp } from "../main";
import { el, button, segmented, select, slider, stats, toggle, section } from "./widgets";

export interface Panel {
  readonly visible: boolean;
  setVisible(visible: boolean): void;
  refresh(): void;
  showTunedUrl(url: string): void;
}

type Tone = "ok" | "info" | "warn" | "bad" | "off";

/**
 * The control panel beside the stage: status chips, plain-language problem banners and
 * collapsible sections (open state remembered in this browser). Built once; refresh() only
 * rewrites text and states, twice a second.
 */
export function buildPanel(app: FrameApp, hooks: { toast(text: string): void; copyTunedUrl(): void }): Panel {
  const root = document.getElementById("panel")!;
  root.textContent = "";
  const A = app.actions;
  const L = app.living.actions;
  const refreshers: (() => void)[] = [];
  let tunedUrl: (u: string) => void = () => {};
  let visible = app.config.debug.overlay;
  const on = (f: () => void): void => {
    refreshers.push(f);
  };

  // ---- chips ----
  const chipRow = el("div", { className: "chips", role: "status" });
  const chip = (label: string): ((text: string, tone: Tone) => void) => {
    const c = el("span", { className: "chip" });
    const l = el("span", { className: "chip-label", textContent: label });
    const v = el("span", { className: "chip-value" });
    c.append(l, v);
    chipRow.append(c);
    return (text, tone) => {
      v.textContent = text;
      c.dataset["tone"] = tone;
    };
  };
  const chipDisplay = chip("Display");
  const chipHolo = chip("Hologram");
  const chipCamera = chip("Camera");
  const chipMic = chip("Microphone");
  const chipDirector = chip("Director");
  const chipFps = chip("Frame rate");
  const banners = el("div", { className: "banners", role: "alert" });
  root.append(el("h1", { className: "title", textContent: "Living frame" }), chipRow, banners);

  // ---- Hologram ----
  {
    const body = section(root, "hologram", "Hologram", true);
    const enter = button("Enter Looking Glass", () => void A.toggleSession(), { primary: true, kbd: "L" });
    const access = button("Allow display access", () => void A.requestDisplayAccess(), { kbd: "G", title: "Lets the library place the hologram window on the Go" });
    body.append(el("div", { className: "button-row" }, enter.button, access.button));
    const line = el("p", { className: "note" });
    body.append(line);
    const presetLabel = (id: string): string => {
      const p = findViewPreset(id, app.lg.sideLimit());
      return p ? `${id} — ${p.columns * p.rows} views, ${p.columns}×${p.rows}, tile ${Math.round(p.quiltWidth / p.columns)}×${Math.round(p.quiltHeight / p.rows)}` : id;
    };
    const views = select("views", VIEW_PRESET_IDS.map((id) => [id, presetLabel(id)]), (v) => A.setViews(v));
    body.append(row("Quilt preset", views, "V"));
    const a = select("slot-a", VIEW_PRESET_IDS.map((id) => [id, id]), (v) => A.setAB(v, app.config.ab.b));
    const b = select("slot-b", VIEW_PRESET_IDS.map((id) => [id, id]), (v) => A.setAB(app.config.ab.a, v));
    const flip = button("Flip", () => A.flipAB(), { kbd: "X" });
    const showing = el("span", { className: "muted" });
    body.append(el("div", { className: "row" }, el("span", { className: "row-label", textContent: "A / B" }), el("div", { className: "inline" }, labelled("A", a), labelled("B", b), flip.button, showing)));
    const inline = segmented("Inline view", INLINE_VIEWS.map((v) => [v, v === "center" ? "Centre" : v[0]!.toUpperCase() + v.slice(1)]), (v) => A.setInlineView(v as InlineViewName));
    body.append(row("Inline view", inline.el, "I"));
    const filter = select("filter", [["0", "0 · nearest view"], ["1", "1 · blend two"], ["2", "2 · gaussian, 3 views"], ["3", "3 · gaussian, 21 views"]], (v) => A.setFiltering(Number(v)));
    body.append(row("View blending", filter, "F"));
    on(() => {
      const s = app.lg.status;
      enter.label.textContent = app.lg.presenting ? "Exit Looking Glass" : s.xr === "starting" ? "Starting…" : "Enter Looking Glass";
      enter.button.disabled = s.xr === "unavailable" || s.xr === "starting";
      access.button.hidden = s.windowManagement !== "prompt";
      line.textContent = statusLine(app);
      views.value = app.config.lookingGlass.views;
      a.value = app.config.ab.a;
      b.value = app.config.ab.b;
      showing.textContent = `showing ${app.state.abShowing.toUpperCase()}${app.state.lastFlipMs !== null ? ` · flip ${app.state.lastFlipMs} ms` : ""}`;
      inline.set(app.state.inline);
      filter.value = String(app.config.lookingGlass.filterMode);
    });
  }

  // ---- Scene ----
  {
    const body = section(root, "scene", "Scene", true);
    const ids = CatHost.entryIds();
    const cat = select("cat-entry", ids.map((id) => [id, id]), (v) => void A.setCat(v));
    body.append(row("Cat", cat));
    const lights = segmented("Lighting", [["on", "Lights on"], ["off", "Lights off"]], (v) => A.setLighting(v as LightingPreset));
    body.append(row("Lighting", lights.el, "/"));
    const backdrop = segmented("Backdrop", [["shelf", "Shelf"], ["black", "Black"], ["none", "None"]], (v) => A.setBackdrop(v as Backdrop));
    body.append(row("Backdrop", backdrop.el, "B"));
    const motion = segmented("Animation", [["smooth", "Smooth"], ["stepped", `Stepped ${app.config.animation.stepFps}/s`]], (v) => A.setStepped(v === "stepped"));
    body.append(row("Animation", motion.el, "M"));
    const chart = toggle("test-chart", "Show the test chart instead of the cat", (v) => A.setTestChart(v));
    body.append(row("Test chart", chart.el, "T"));

    body.append(el("h3", { textContent: "Try an action" }));
    const act = select("try-action", ACTIONS.map((x) => [x, x.replace(/_/g, " ")]), () => {});
    const mood = select("try-mood", MOODS.map((x) => [x, x]), () => {});
    body.append(el("div", { className: "grid3" }, labelled("Action", act), labelled("Mood", mood)));
    body.append(el("div", { className: "button-row" },
      button("Play", () => {
        L.setMood(mood.value as MoodId);
        L.playAction(act.value as ActionId);
      }, { primary: true }).button,
      button("Sample beat", () => void L.playSampleBeat(), { kbd: "Y", title: "Local one-step beat for the next action" }).button,
    ));

    // Walking and ghost actions (contract 3 cats; a contract 2 cat ignores them, as on the bench).
    body.append(el("h3", { textContent: "Walk and ghost" }));
    const play = (a: ActionId) => () => L.playAction(a);
    const walkRow = el("div", { className: "button-row" },
      button("Home", play("go_home"), { title: "go_home: walk to the middle at the front (face at the glass)" }).button,
      button("Left", play("go_left"), { title: "go_left: walk toward the viewer's left wall" }).button,
      button("Right", play("go_right"), { title: "go_right: walk toward the viewer's right wall" }).button,
      button("Back", play("go_back"), { title: "go_back: walk to the middle, 3.5 cm behind the glass" }).button,
    );
    const ghostRow = el("div", { className: "button-row" },
      button("Leave ←", play("leave_left"), { title: "leave_left: hop up and through the left wall" }).button,
      button("Leave →", play("leave_right"), { title: "leave_right: hop up and through the right wall" }).button,
      button("Enter ←", play("enter_left"), { title: "enter_left: leap out of the left wall, land, walk home" }).button,
      button("Enter →", play("enter_right"), { title: "enter_right: leap out of the right wall, land, walk home" }).button,
    );
    const extraRow = el("div", { className: "button-row" },
      button("Away", play("away"), { title: "away: leave through the nearer wall and stay gone (the page brings it back after 8 minutes if no beat does)" }).button,
      button("Peek", play("peek"), { title: "peek: from away, look in through the wall it left by, then hop in" }).button,
      button("Float", play("float"), { title: "float: a playful ghost hover" }).button,
    );
    const walkNote = el("p", { className: "note" });
    body.append(walkRow, ghostRow, extraRow, walkNote);
    const glow = toggle("wall-glow", "The book-cover wall glows softly where the cat passes through it", (v) => A.setWallGlow(v));
    body.append(row("Wall glow", glow.el));

    const bubbles = toggle("bubbles", "Speech bubbles (test only: version 3 and 4 beats carry no text)", (v) => A.setBubbles(v));
    const longest = button("Test line", () => void A.say(), { title: "Show an 80-character bubble from the cat" });
    body.append(row("Speech bubbles", el("div", { className: "inline" }, bubbles.el, longest.button)));
    const fig = stats(body, ["Instance", "Doing", "Where", "Crossing", "Placement", "Stage", "Beat", "Gaze"]);
    on(() => {
      const host = app.cat;
      if (cat.value !== app.state.cat && ids.includes(app.state.cat)) cat.value = app.state.cat;
      lights.set(app.state.lighting);
      backdrop.set(app.state.backdrop);
      motion.set(app.state.stepped ? "stepped" : "smooth");
      chart.set(app.state.testChart);
      bubbles.set(app.state.bubbles);
      longest.button.disabled = app.state.testChart;
      fig["Instance"].set(host.status === "ready" ? `${host.entryId} · contract ${host.contract} · ${host.instance?.skeleton.bones.length ?? 0} bones · updated ${host.updates}×` : host.status === "failed" ? `${host.entryId} failed: ${host.error}` : `${host.entryId || app.state.cat} ${host.status}`, host.status === "failed" ? "warn" : host.status === "ready" ? "" : "muted");
      const c = app.living.conductor;
      const ownBack = c.returnDueAt > 0 ? ` · page peeks in ${Math.max(0, (c.returnDueAt - performance.now()) / 1000).toFixed(0)} s` : "";
      fig["Doing"].set(host.instance ? `${host.currentAction().replace(/_/g, " ")}${c.rest ? ` · resting state ${c.rest.replace(/_/g, " ")}` : ""}${ownBack}` : "—", host.instance ? "" : "muted");
      const w = host.where();
      const walks = host.contract >= 3;
      walkNote.textContent = walks ? "Left and right are the viewer's. Any action interrupts a walk; a cat part-way through a wall finishes the crossing first." : `${host.entryId} follows contract 2: it stays on its spot and ignores these (as on the bench).`;
      for (const r of [walkRow, ghostRow, extraRow]) for (const b of r.querySelectorAll("button")) b.disabled = !walks;
      glow.set(app.state.wallGlow);
      if (!w) {
        fig["Where"].set("—", "muted");
        fig["Crossing"].set("—", "muted");
      } else if (!walks) {
        fig["Where"].set("on its spot (contract 2)", "muted");
        fig["Crossing"].set("— (contract 2)", "muted");
      } else {
        const away = c.awaySince >= 0 ? ` for ${((performance.now() - c.awaySince) / 1000).toFixed(0)} s${c.leftBy ? ` (left by the ${c.leftBy} wall)` : ""}` : "";
        const beyond = Math.abs(w.x) > app.config.box.width / 2 ? `beyond the ${w.x < 0 ? "left" : "right"} wall` : null;
        const place = !w.drawn ? `away, nothing drawn${away}` : beyond ?? (w.spot ? `at ${w.spot}` : "between spots");
        fig["Where"].set(`${place} · x ${w.x.toFixed(1)} z ${w.z.toFixed(1)} cm · heading ${w.headingDeg.toFixed(0)}°${w.lift > 0.05 ? ` · ${w.lift.toFixed(1)} cm off the floor` : ""}`, "num");
        const x = w.crossing;
        const lvl = app.shelfGlow();
        fig["Crossing"].set(x ? `${x.direction} through the ${x.side} wall at y ${x.point.y.toFixed(1)} z ${x.point.z.toFixed(1)} · ${(x.progress * 100).toFixed(0)} % through · glow ${x.glow.toFixed(2)} · wall ${Math.max(lvl.left, lvl.right).toFixed(2)}` : "none", x ? "num" : "muted");
      }
      const furthest = host.furthestZ;
      fig["Placement"].set(walks
        ? `stage origin at the glass, holder z ${host.holderZ.toFixed(1)} cm (Cat front, clamped ${CAT3_HOLDER_RANGE.min}..+${CAT3_HOLDER_RANGE.max}) · sitting height ${host.builtHeight.toFixed(1)} cm · the cat keeps its own front at the glass (no reach sweep)`
        : `front at rest ${host.currentSetback.toFixed(1)} cm · ${furthest === null ? "checking the 12 actions…" : `furthest reach in ${host.reach?.maxFrontAction.replace(/_/g, " ")}: ${Math.abs(furthest).toFixed(2)} cm ${furthest > 0 ? "in front of" : "behind"} the glass`}${host.pushBack > 0 ? ` · moved back ${host.pushBack.toFixed(2)} cm` : ""}`, "num");
      const st = c.stage;
      const sg = st.stage;
      const source = st.origin === "default" ? "page default" : st.origin === "local" ? `local test (${sg.source})` : `director (${sg.source})`;
      fig["Stage"].set(`${sg.energy}${st.woken && (sg.energy === "asleep" || sg.energy === "drowsy") ? " (woken: idling as if awake)" : ""} · ${sg.mood}${sg.reason ? ` · “${sg.reason}”` : ""} · ${source}`, st.origin === "default" ? "muted" : "");
      const p = c.player;
      const beat = p.current;
      const step = p.step;
      const last = c.lastEnd;
      fig["Beat"].set(beat && step
        ? `${beat.id} (${c.lastBeat?.origin === "local" ? "local" : beat.source}${beat.inReplyTo ? `, re ${beat.inReplyTo}` : ""}) ${p.stepIndex + 1}/${beat.steps.length} ${p.state}: ${step.action} · ${step.mood} · look ${step.lookAt}`
        : `none · ${p.completed} done · ${p.replaced} replaced${last ? ` · last ${last.id} ${last.how}` : ""}`, beat ? "" : "muted");
      fig["Gaze"].set(app.living.conductor.gaze.describe(), "muted");
    });
  }

  // ---- Tuning ----
  {
    const body = section(root, "tuning", "Tuning", false);
    const lg = app.config.lookingGlass;
    // The size rebuilds the cat, so it waits until the slider has rested for a moment.
    let sizeTimer = 0;
    const setSize = (v: number): void => {
      app.config.cat.height = v;
      window.clearTimeout(sizeTimer);
      sizeTimer = window.setTimeout(() => void A.setCatSize(v).then((m) => hooks.toast(m)), 350);
    };
    const sliders = [
      slider("Depth strength", 0, 2, 0.05, () => lg.depthiness, (v) => A.tune({ depthiness: v }), (v) => `${v.toFixed(2)}×`, "[ ]"),
      slider("Scene size", 6, 26, 0.05, () => lg.targetDiam, (v) => A.tune({ targetDiam: v }), (v) => `${v.toFixed(2)} cm`, "- ="),
      slider("Focus height", 0, 14, 0.1, () => lg.targetY, (v) => A.tune({ targetY: v }), (v) => `${v.toFixed(1)} cm`, "↑ ↓"),
      slider("Focal plane", -8, 3, 0.1, () => lg.targetZ, (v) => A.tune({ targetZ: v }), (v) => `${v.toFixed(1)} cm`, ", ."),
      slider("Field of view", 5, 40, 0.5, () => lg.fovDeg, (v) => A.tune({ fovDeg: v }), (v) => `${v.toFixed(1)}°`, "9 0"),
      slider("Pitch", -20, 20, 0.5, () => lg.pitchDeg, (v) => A.tune({ pitchDeg: v }), (v) => `${v.toFixed(1)}°`, "P"),
      slider("Cat front (0 = glass)", -8, 5, 0.1, () => app.config.cat.setback, (v) => A.setCharacterSetback(v), (v) => `${v.toFixed(1)} cm`),
      slider("Cat size (sitting height)", CAT_HEIGHT_RANGE.min, CAT_HEIGHT_RANGE.max, 0.1, () => app.config.cat.height, (v) => setSize(v), (v) => `${v.toFixed(1)} cm`),
    ];
    for (const s of sliders) body.append(s.el);
    const url = el("p", { className: "note mono wrap" });
    body.append(el("div", { className: "button-row" },
      button("Reset tuning", () => A.resetTuning(), { kbd: "R" }).button,
      button("Copy tuned URL", () => hooks.copyTunedUrl(), { kbd: "C" }).button,
    ), url);
    on(() => {
      for (const s of sliders) s.sync();
    });
    tunedUrl = (u) => {
      url.textContent = u;
    };
  }

  // ---- Camera and microphone ----
  {
    const body = section(root, "camera", "Camera and microphone", true);
    const cam = button("Turn camera on", () => void L.toggleCamera(), { primary: true, kbd: "E" });
    const sim = button("Simulate a viewer", () => L.toggleSimulation(), { kbd: "Q", title: "The pointer stands in for a person: across = angle, up/down = height, wheel = distance" });
    body.append(el("div", { className: "button-row" }, cam.button, sim.button));
    const mic = toggle("microphone", "Microphone: sound level, speaking and sound labels (classified on this computer)", () => void L.toggleMicrophone());
    body.append(row("Microphone", mic.el, "\\"));
    const sourceChoices: [string, string][] = [["device", "This Mac"], ["network", "Network camera"]];
    const camSource = segmented("Camera source", sourceChoices, (v) => void L.setCameraSource(v as SensorSource));
    body.append(row("Camera source", camSource.el));
    const micSource = segmented("Microphone source", sourceChoices, (v) => void L.setMicSource(v as SensorSource));
    body.append(row("Microphone source", micSource.el));
    body.append(el("p", { className: "note", textContent: "Nothing from the camera or the microphone is stored or sent. The network camera's picture and sound come to this computer over the home network and stay here. Only the contract's events (numbers and short labels) go to the director. Speech to text stays off." }));
    const simRow = el("div", { className: "button-row" },
      button("Person 1", () => L.simulatePerson(0), { kbd: "N", title: "Follows the pointer" }).button,
      button("Person 2", () => L.simulatePerson(1), { kbd: "⇧N", title: "Stands to the left" }).button,
      button("Wave", () => L.simulateGesture("wave"), { kbd: "U" }).button,
      button("Stall", () => L.simulateStall(!app.living.simulator.stalled), { kbd: "H", title: "Freeze the simulated camera" }).button,
    );
    body.append(simRow);
    const st = stats(body, ["Pipeline", "Network camera", "Viewer", "Reflex", "Sound", "Pose", "Gestures", "Faces", "Classifier", "Inference", "Frame time", "Source", "Settings"]);
    on(() => {
      const senses = app.living.senses;
      const s = app.living.simulator;
      const ps = app.living.perceptionStatus;
      cam.label.textContent = senses.cameraRunning || senses.camera === "requesting" ? "Turn camera off" : "Turn camera on";
      sim.label.textContent = s.enabled ? "Stop simulating" : "Simulate a viewer";
      mic.set(senses.micOn);
      camSource.set(app.config.camera.source);
      micSource.set(app.config.microphone.source);
      const feed = senses.network;
      const now = performance.now();
      st["Network camera"].set(feed ? networkLine(feed, app.config.camera.networkUrl, now) : `not used · ${app.config.camera.networkUrl}`, feed?.state === "connected" ? "num" : feed?.state === "retrying" ? "warn" : "muted");
      simRow.hidden = !s.enabled;
      st["Pipeline"].set(`${ps.state}${ps.note ? ` — ${ps.note}` : ""}`, ps.state === "ok" ? "" : ps.state === "stalled" ? "warn" : "muted");
      const r = app.living.reflexes;
      const f = r.focus;
      st["Viewer"].set(r.present
        ? `#${f.id} · ${signed(f.angleDeg)}° across · ${signed(f.elevationDeg ?? 0)}° up · ${f.distanceM !== undefined ? `${f.distanceM.toFixed(2)} m` : `distance unknown (${r.options.defaultDistanceM} m assumed)`}${f.facing ? " · facing" : ""} → (${xyz(r.point)}) cm`
        : s.enabled ? `nobody (${s.count} simulated present)` : app.living.cameraStatus.state === "ok" ? "nobody" : "unknown (camera not running)", r.present ? "num" : "muted");
      st["Reflex"].set(r.lastReaction ? `${r.lastReaction}, ${((performance.now() - r.lastReactionAt) / 1000).toFixed(0)} s ago` : "none yet", "muted");
      const snd = app.living.sound;
      st["Sound"].set(snd ? `level ${snd.level.toFixed(2)}${snd.speaking ? " · speaking" : ""}` : senses.micOn ? `microphone ${senses.mic}` : `off${senses.micError ? ` (${senses.mic}: ${senses.micError})` : ""}`, snd ? "num" : "muted");
      const p = senses.stats;
      const task = (t: NonNullable<typeof p>["tasks"]["pose"]): string => `${t.status}${t.delegate ? ` (${t.delegate})` : ""} · ${t.rateHz.toFixed(1)} of ${t.targetHz}/s · ${t.avgMs.toFixed(1)} ms, worst ${t.maxMs.toFixed(1)}`;
      const camOn = p !== null && senses.cameraRunning;
      for (const [k, name] of [["Pose", "pose"], ["Gestures", "gestures"], ["Faces", "faces"]] as const) st[k].set(camOn ? task(p.tasks[name]) : "not loaded", camOn ? "num" : "muted");
      const a = p?.audio;
      st["Classifier"].set(a && senses.micOn ? `${a.classifier.status}${a.classifier.where ? ` in the ${a.classifier.where === "worker" ? "Worker" : "main thread"}` : ""} · ${a.classifier.rateHz.toFixed(1)}/s · ${a.classifier.avgMs.toFixed(1)} ms${a.silent ? " · room silent, idle" : ""}` : "not loaded", a && senses.micOn ? "num" : "muted");
      const fs = app.stats;
      st["Inference"].set(p ? `${p.inferenceMsPerSecond.toFixed(0)} ms per second = ${(p.inferenceMsPerSecond / 10).toFixed(1)}% of the main thread` : "—", p ? "num" : "muted");
      const base = app.living.baseline;
      st["Frame time"].set(`${fs.avgFrameMs.toFixed(1)} ms avg, ${fs.p95FrameMs.toFixed(1)} ms p95${base ? ` (before camera ${base.avgFrameMs.toFixed(1)} / ${base.p95FrameMs.toFixed(1)})` : ""}`, "num");
      st["Source"].set(camOn ? `${p.videoWidth}×${p.videoHeight} at ${p.sourceFps.toFixed(0)} fps · ${p.people} people · ${p.stalls} stalls · ${p.deferredRuns} deferred` : "—", camOn ? "num" : "muted");
      const cc = app.config.camera;
      const fovNote = senses.cameraSource === "network" ? `network camera FOV ${cc.networkFovDeg}°${cc.networkFovDeg === NETWORK_CAMERA_FOV_DEG ? " (estimate: measure it, ?camFov=)" : ""}` : `FOV ${cc.fovDeg}°`;
      st["Settings"].set(`${fovNote} · yaw ${cc.yawDeg}° · pitch ${cc.pitchDeg}° · ${cc.mirrored ? "mirrored" : "not mirrored"} · pose ${cc.poseHz ?? 12}/s · gestures ${cc.gestureHz === 0 ? "off" : `${cc.gestureHz ?? 6}/s`} · faces ${cc.faceHz === 0 ? "off" : `${cc.faceHz ?? 5}/s`}${cc.senseDelegate ? ` · ${cc.senseDelegate.toUpperCase()} asked for` : ""}${cc.waveMinPx !== undefined ? ` · wave floor ${cc.waveMinPx} px` : ""}${cc.waveMinSW !== undefined ? ` · wave swing ${cc.waveMinSW} SW` : ""}`, "muted");
    });
  }

  // ---- Director ----
  {
    const body = section(root, "director", "Director", true);
    const st = stats(body, ["Connection", "Model", "Requests today", "Cost today", "Last skip", "Beats", "Recent", "Problem"]);
    body.append(el("h3", { textContent: "Fire a test event" }));
    const grid = el("div", { className: "grid2" });
    TEST_EVENT_TYPES.forEach((t, i) => grid.append(button(t.replace(/_/g, " "), () => void L.sendEvent(t), { kbd: String(i + 1) }).button));
    body.append(grid);
    const link = button("Disconnect", () => {
      if (app.living.director?.state === "off") L.connectDirector();
      else L.disconnectDirector();
    });
    body.append(el("div", { className: "button-row" }, link.button));
    on(() => {
      const d = app.living.director;
      link.button.hidden = !d;
      if (!d) {
        st["Connection"].set("switched off (?director=0)", "muted");
        for (const k of ["Model", "Requests today", "Cost today", "Last skip", "Beats", "Problem"] as const) st[k].set("—", "muted");
        st["Recent"].set(recentLines(), "muted mono");
        return;
      }
      link.label.textContent = d.state === "off" ? "Connect" : "Disconnect";
      const s = d.status;
      const conn = d.state === "waiting" ? `offline — retrying in ${Math.max(0, (d.nextRetryAt - performance.now()) / 1000).toFixed(0)} s` : d.state === "open" ? `connected${s ? ` · ${s.aiMode !== undefined ? directorModeLabel(s) : `${s.mode} mode`}` : ""}` : d.state;
      st["Connection"].set(conn, d.state === "open" ? (s?.mode === "live" ? "warn" : "") : "muted");
      st["Model"].set(s ? `${s.modelState}${s.model ? ` (${s.model})` : ""}${s.modelNote ? ` — ${s.modelNote}` : ""}` : "—", s ? "" : "muted");
      st["Requests today"].set(s ? `${s.requestsToday} of ${s.requestsCap}` : "—", "num");
      st["Cost today"].set(s ? `$${s.estimatedCostTodayUsd.toFixed(4)} of $${s.costCapUsd.toFixed(2)} (estimate)` : "—", "num");
      st["Last skip"].set(s?.lastSkipReason ?? "—", "muted");
      st["Beats"].set(`${d.beatsReceived} received · ${d.beatsRejected} rejected · beat_done sent ${d.beatDoneSent} · stages ${d.stagesReceived} · messages sent ${d.sent}, dropped ${d.dropped}${d.lastRejected ? ` · last rejected: ${d.lastRejected}` : ""}`, "num");
      st["Recent"].set(recentLines(), "muted mono");
      st["Problem"].set(d.lastError || "none", d.lastError ? "warn" : "muted");
    });
  }

  function recentLines(): string {
    const now = performance.now();
    return app.living.recent().slice(0, 6).map((e) => `${((now - e.at) / 1000).toFixed(0).padStart(3)} s  ${e.text}`).join("\n") || "—";
  }

  // ---- Performance ----
  {
    const body = section(root, "performance", "Performance", false);
    const st = stats(body, ["Frame rate", "Slowest frames", "Render time", "Draw calls", "Triangles", "Quilt", "Stalls"]);
    body.append(el("div", { className: "button-row" },
      button("Sweep presets", () => void A.benchmark().catch(() => {}), { kbd: "K" }).button,
      button("3-minute soak", () => void A.soak({ minutes: 3, sampleEveryS: 10 }).catch(() => {}), { kbd: "⇧K" }).button,
      button("Copy results", () => void A.copyLastBenchmark().then((m) => hooks.toast(m)), { kbd: "J" }).button,
    ));
    const summary = el("pre", { className: "summary" });
    body.append(summary);
    on(() => {
      const x = app.stats;
      const views = x.views || 1;
      st["Frame rate"].set(`${x.avgFps.toFixed(1)} fps`, "num");
      st["Slowest frames"].set(`p95 ${x.p95FrameMs.toFixed(1)} ms · worst ${x.worstFrameMs.toFixed(1)} ms`, "num");
      st["Render time"].set(`CPU ${x.avgCpuMs.toFixed(2)} ms · GPU ${x.avgGpuMs === null ? (x.gpuTimer === "available" ? "…" : "n/a") : `${x.avgGpuMs.toFixed(2)} ms`}`, "num");
      st["Draw calls"].set(app.lg.presenting ? `${x.drawCalls} per frame · ${(x.drawCalls / views).toFixed(1)} per view` : `${x.drawCalls} per view (plain view)`, "num");
      st["Triangles"].set(`${fmtCount(x.trianglesPerFrame)} per frame · ${fmtCount(x.sceneTrianglesPerView)} in the scene`, "num");
      const p = app.lg.currentPreset();
      st["Quilt"].set(`${x.quilt} (${x.quiltMegapixels} MP) · tile ${x.tile} · ${p.columns * p.rows} views · ~${Math.round((p.quiltWidth * p.quiltHeight * 8) / 1e6)} MB`, "num");
      st["Stalls"].set(x.stalls ? `${x.stalls} (last ${x.lastStallMs} ms)` : "none", "num");
      const text = [app.lastBenchmark ? `last: ${app.lastBenchmark.summary}` : "", app.benchmarkText ?? ""].filter(Boolean).join("\n\n");
      summary.textContent = text || "No benchmark yet. Run one with the hologram on the Go and this window visible.";
    });
  }

  // ---- Help ----
  {
    const body = section(root, "help", "Help", false);
    const dl = el("dl", { className: "keys" });
    for (const [k, what] of KEY_HELP) dl.append(el("dt", {}, ...k.split(" ").map((part) => (part === "/" && k !== "/" ? document.createTextNode(" / ") : el("kbd", { textContent: part })))), el("dd", { textContent: what }));
    body.append(dl);
    body.append(el("h3", { textContent: "URL parameters" }), el("p", { className: "note mono wrap", textContent: URL_PARAMS.join("  ") }));
  }

  const refresh = (): void => {
    if (!visible) return;
    updateChips();
    updateBanners();
    for (const f of refreshers) f();
  };

  function updateChips(): void {
    const s = app.lg.status;
    if (s.library === "failed") chipDisplay("library failed", "bad");
    else if (s.calibrationSource === "bridge") chipDisplay("Go, live from Bridge", "ok");
    else if (s.calibrationSource === "saved") chipDisplay(s.bridge === "unreachable" ? "Go, saved calibration (Bridge off)" : "Go, saved calibration", "info");
    else chipDisplay("No Looking Glass", "warn");
    chipHolo(app.lg.presenting ? `on, ${app.state.views} views` : s.xr === "starting" ? "starting" : "off", app.lg.presenting ? "ok" : "off");
    const senses = app.living.senses;
    const cs = app.living.cameraStatus.state;
    // The source rides along in the pill: "ok · network" is the network camera, plain "ok" this Mac.
    const camNet = senses.cameraSource === "network" ? " · network" : "";
    if (app.living.simulator.enabled) chipCamera(app.living.simulator.stalled ? "simulated, stalled" : "simulated", app.living.simulator.stalled ? "warn" : "info");
    else if (senses.camera === "denied" || senses.camera === "no camera" || senses.camera === "failed") chipCamera(`${senses.camera === "denied" ? "blocked" : senses.camera}${camNet}`, "bad");
    else if (senses.camera === "retrying" || senses.camera === "connecting") chipCamera(`${senses.camera}${camNet}`, senses.camera === "retrying" ? "warn" : "info");
    else chipCamera(`${cs === "ok" ? "ok" : cs === "starting" || senses.camera === "requesting" || senses.camera === "loading" ? "starting" : cs === "stalled" ? "stalled" : "off"}${senses.cameraRunning ? camNet : ""}`, cs === "ok" ? "ok" : cs === "stalled" ? "warn" : cs === "starting" ? "info" : "off");
    const m = senses.mic;
    const micNet = senses.micSource === "network" && senses.micOn ? " · network" : "";
    if (m === "denied" || m === "no microphone" || m === "failed") chipMic(`${m === "denied" ? "blocked" : m}${senses.micSource === "network" ? " · network" : ""}`, "bad");
    else chipMic(`${m === "running" ? "ok" : m === "requesting" || m === "starting" ? "starting" : m === "stalled" ? "stalled" : m === "connecting" || m === "retrying" ? m : "off"}${micNet}`, m === "running" ? "ok" : m === "stalled" || m === "retrying" ? "warn" : m === "off" ? "off" : "info");
    const d = app.living.director;
    const ds = d?.status;
    if (!d) chipDirector("switched off", "off");
    else if (d.state !== "open") chipDirector("offline", "off");
    else chipDirector(`${ds ? directorModeLabel(ds) : "?"}${ds && ds.modelState !== "off" ? `, model ${ds.modelState}` : ""}`, ds?.mode === "live" ? "warn" : "ok");
    const fps = app.stats.avgFps;
    chipFps(`${fps.toFixed(0)} fps`, fps >= 55 ? "ok" : fps >= 28 ? "info" : "warn");
  }

  function updateBanners(): void {
    const s = app.lg.status;
    const list: [Tone, string][] = [];
    if (app.state.contextLost) list.push(["bad", "The graphics context was lost, so the hologram session ended. Reload the page."]);
    if (s.library === "failed") list.push(["bad", `The Looking Glass library did not load (${s.libraryError ?? "unknown error"}). Only the plain view works; reload to retry.`]);
    if (s.windowManagement === "denied") list.push(["bad", "Display access is blocked, so no hologram window can open. Allow “Window management” for this site in Chrome's site settings, then reload."]);
    else if (s.windowManagement === "prompt" && !app.lg.presenting) list.push(["info", "Before entering, press Allow display access (G) so the hologram window opens on the Go."]);
    if (app.lg.presenting && s.popup === "open" && s.goScreen !== null && !s.goScreen.startsWith("LKG")) list.push(["warn", "The hologram window opened on the wrong screen. Drag it onto the Go and double-click it."]);
    if (!app.state.pageVisible) list.push(["warn", "This page is hidden, so the browser has stopped its frames. Bring it back to the front."]);
    else if (app.stats.frames > 0 && app.stats.avgFps < 10) list.push(["warn", "Frames are being throttled (window in the background or covered). Bring it to the front before judging motion or timing."]);
    const senses = app.living.senses;
    if (senses.camera === "denied") list.push(["bad", "The camera was refused. Allow the camera for this site in Chrome's site settings, then press Turn camera on."]);
    else if (senses.camera === "no camera") list.push(["warn", `No camera is available (${senses.cameraError}). Plug one in, or use Simulate a viewer (Q).`]);
    else if (senses.camera === "failed") list.push(["bad", `The camera could not start: ${senses.cameraError}.`]);
    if (app.living.cameraStatus.state === "stalled") list.push(["warn", `The camera stopped sending frames. The cat rests until it recovers; nobody is treated as having left.${senses.cameraSource === "network" ? " A network camera gets a fresh connection after 5 s." : ""}`]);
    const feed = senses.network;
    if (feed && feed.state === "retrying" && (senses.camera === "retrying" || senses.mic === "retrying")) {
      list.push(["warn", `The network camera is not coming through: ${feed.error}. Trying again in ${Math.max(0, (feed.retryAt - performance.now()) / 1000).toFixed(0)} s; the cat carries on meanwhile.`]);
    }
    if (senses.mic === "denied") list.push(["bad", "The microphone was refused. Allow the microphone for this site in Chrome's site settings, then switch it on again. Everything else carries on."]);
    else if (senses.mic === "no microphone") list.push(["warn", `No microphone is available (${senses.micError}). Everything else carries on.`]);
    else if (senses.mic === "failed") list.push(["bad", `The microphone could not start: ${senses.micError}. Everything else carries on.`]);
    else if (senses.mic === "stalled") list.push(["warn", `The microphone stopped sending audio${senses.micError ? ` (${senses.micError})` : ""}. Click the page if the browser paused audio.`]);
    if (app.cat.status === "failed") list.push(["bad", `The cat “${app.cat.entryId}” could not be shown: ${app.cat.error}.`]);
    if (s.notice) list.push(["info", s.notice]);
    if (app.state.urlWarnings.length) list.push(["info", `Ignored in the URL: ${app.state.urlWarnings.join("; ")}.`]);
    const key = list.map(([t, m]) => t + m).join("|");
    if (banners.dataset["key"] === key) return;
    banners.dataset["key"] = key;
    banners.textContent = "";
    for (const [tone, msg] of list) {
      const p = el("p", { className: "banner", textContent: msg });
      p.dataset["tone"] = tone;
      banners.append(p);
    }
  }

  const setVisible = (v: boolean): void => {
    visible = v;
    root.hidden = !v;
    app.layout();
    refresh();
  };
  root.hidden = !visible;
  app.layout();

  return {
    get visible() {
      return visible;
    },
    setVisible,
    refresh,
    showTunedUrl: (u) => tunedUrl(u),
  };
}

function row(label: string, control: HTMLElement, key?: string): HTMLElement {
  const id = control.id || (control.querySelector("[id]") as HTMLElement | null)?.id;
  const l = el("label", { className: "row-label", textContent: label });
  if (id) l.htmlFor = id;
  if (key) l.append(el("kbd", { textContent: key }));
  return el("div", { className: "row" }, l, control);
}

function labelled(text: string, control: HTMLElement): HTMLElement {
  const l = el("label", { className: "mini" }, el("span", { textContent: text }), control);
  return l;
}

/** One line about the network camera's connection, for the panel. */
function networkLine(feed: FeedLike, url: string, now: number): string {
  const count = `${feed.connections} connection${feed.connections === 1 ? "" : "s"} so far`;
  switch (feed.state) {
    case "connected":
      return `connected for ${((now - feed.connectedAt) / 1000).toFixed(0)} s · ${feed.video ? "picture" : "no picture"}, ${feed.audio ? "sound" : "no sound"} · ${count} · ${url}`;
    case "connecting":
      return `connecting to ${url}…`;
    case "retrying":
      return `down: ${feed.error} · next try in ${Math.max(0, (feed.retryAt - now) / 1000).toFixed(0)} s · ${count}`;
    default:
      return `closed · ${count} · ${url}`;
  }
}

function signed(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
}

function xyz(p: { x: number; y: number; z: number }): string {
  return `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
}

function fmtCount(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
}
