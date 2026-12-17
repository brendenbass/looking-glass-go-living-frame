// The activity level (how lively the cat is while someone is there): `./frame activity` and the
// Activity line of `./frame status`. The director keeps the level (director/data/activity.json);
// this file only reads it from the director's status and, for `./frame activity <level>`, asks the
// director to change it as a local tool (hello role "tool", then one command; nothing else is sent).

export const ACTIVITY_LEVELS = ["low", "moderate", "high"];

/** What each level means, in a few words (the numbers live in director/src/activity.ts). */
const MEANING = {
  low: "with company, a small gesture now and then",
  moderate: "the default: with company, something of its own about every minute",
  high: "with company, something of its own about every half minute, wall hops included",
};

/** One plain line about the activity level, from a director status read (see readDirectorStatus in homekit.mjs). */
export function activityLine(read, port) {
  if (!read || !read.ok) return `unknown (no director answers on port ${port})`;
  const level = read.status?.activity;
  if (!ACTIVITY_LEVELS.includes(level)) return "not reported: the running director is from before the activity level (it takes effect when the frame next starts)";
  return `${level} (${MEANING[level]}). Alone the cat is the same at every level. Change it with Lively in the Home app or ./frame activity low|moderate|high.`;
}

/**
 * Asks the director on 127.0.0.1:<port> to set the activity level, as a local tool, and waits for
 * the status that shows it. Resolves { ok: true, status } or { ok: false, error, code? }. Sends
 * exactly two frames: the tool hello and the command.
 */
export function setDirectorActivity(port, level, timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (!ACTIVITY_LEVELS.includes(level)) {
      resolve({ ok: false, error: `the level must be low, moderate or high (got "${level}")` });
      return;
    }
    let ws = null;
    let finished = false;
    let sent = false;
    const done = (v) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // already closed
      }
      resolve(v);
    };
    const timer = setTimeout(() => done({ ok: false, error: sent ? "the director did not confirm the new level in time" : "no answer in time" }), timeoutMs);
    try {
      ws = new WebSocket(`ws://127.0.0.1:${port}`);
    } catch (err) {
      done({ ok: false, error: String(err?.message ?? err) });
      return;
    }
    ws.onopen = () => {
      ws.send(JSON.stringify({ kind: "hello", protocol: 4, role: "tool" }));
      ws.send(JSON.stringify({ kind: "command", command: { type: "activity", level } }));
      sent = true;
    };
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!m || typeof m !== "object") return;
      if (m.kind === "status" && m.status && typeof m.status === "object" && m.status.activity === level && sent) done({ ok: true, status: m.status });
      else if (m.kind === "error") {
        const code = typeof m.code === "string" ? m.code : undefined;
        const error =
          code === "invalid_command"
            ? "the running director does not know the activity level yet (it was started before it existed); restart the frame first"
            : typeof m.message === "string"
              ? m.message.slice(0, 200)
              : "the director refused";
        done({ ok: false, error, code });
      }
    };
    ws.onerror = () => done({ ok: false, error: "not reachable" });
    ws.onclose = () => done({ ok: false, error: "the connection closed" });
  });
}

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function seconds(ms) {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m} min` : `${Math.round(m / 60)} h`;
}

/**
 * The page's wave record (builder W's `senses.wave` in the heartbeat) in one line; null when the
 * page sends none. `heartbeatAgoMs`: how old the heartbeat is, added to the last wave's age.
 * Example: "Waves: 14 raised arms, 9 counted as a wave, 2 open-hand hellos, 1 answered late.
 * Last: 40 s ago, not counted (swing 0.21 of 0.28)."
 */
export function waveLine(body, heartbeatAgoMs = 0) {
  const w = body && typeof body === "object" && body.senses && typeof body.senses === "object" ? body.senses.wave : undefined;
  if (!w || typeof w !== "object" || Array.isArray(w)) return null;
  const parts = [];
  if (fin(w.arms)) parts.push(count(w.arms, "raised arm", "raised arms"));
  if (fin(w.waves)) parts.push(`${w.waves} counted as a wave`);
  if (fin(w.palms)) parts.push(count(w.palms, "open-hand hello", "open-hand hellos"));
  if (fin(w.held)) parts.push(`${w.held} answered late`);
  let text = `Waves: ${parts.length ? parts.join(", ") : "no numbers yet"}.`;
  const last = w.last;
  if (last && typeof last === "object") {
    const ago = fin(last.agoMs) ? `${seconds(last.agoMs + (fin(heartbeatAgoMs) ? heartbeatAgoMs : 0))} ago, ` : "";
    const verdict = last.counted === true ? "counted" : last.counted === false ? "not counted" : "verdict unknown";
    // The page's own short reason (printable characters only, kept short); else the numbers.
    const why = typeof last.why === "string" ? last.why.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "";
    const numbers = [fin(last.swingSW) ? `swing ${last.swingSW} shoulder widths` : "", fin(last.swings) ? count(last.swings, "swing", "swings") : "", fin(last.shoulderPx) ? `shoulders ${Math.round(last.shoulderPx)} px` : ""].filter(Boolean).join(", ");
    const detail = why || numbers;
    text += ` Last: ${ago}${verdict}${detail ? ` (${detail})` : ""}.`;
  } else if (last === null) {
    text += " No raised arm yet.";
  }
  return text;
}
