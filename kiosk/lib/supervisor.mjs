// Starting, watching and restarting the frame's helper programs.
//
// Each helper is described by a plain object (a "service spec"), so adding one is one more
// entry in a list:
//
//   {
//     name: "director",                       // short, unique, used for its log file
//     description: "Tells the cat what to do",
//     command: "/opt/homebrew/bin/npm",       // or a function returning one
//     args: ["run", "start"],                 // or a function (called at every start)
//     cwd: "/path/to/folder",
//     env: { NAME: "value" },                 // or a function; added to the launcher's own
//     enabled: true,                          // or a function; false = never started
//     gate: () => ({ open: true }) ,          // optional: start only while open; stopped when closed
//     precheck: async () => ({ skip: false }),// optional: e.g. "someone else already runs it"
//     health: { type: "tcp", port: 8787 },    // or { type: "http", url }, { type: "none" },
//                                             //    { type: "custom", check: async () => bool }
//     restart: { policy: "always", backoffMs: [1000, 2000, 5000, 15000, 30000], resetAfterMs: 60000 },
//     stopTimeoutMs: 5000,
//     onLine: (line, stream) => boolean,      // optional: return true to keep a line out of the log
//     onStart, onExit,                        // optional hooks
//   }

import { spawn } from "node:child_process";
import path from "node:path";
import { Backoff } from "./backoff.mjs";
import { DEFAULT_BACKOFF_MS, DEFAULT_RESET_AFTER_MS, childPath } from "./config.mjs";
import { lineSplitter, RotatingLog } from "./log.mjs";
import { portAnswers, stopTree } from "./procs.mjs";

const val = (v, ...a) => (typeof v === "function" ? v(...a) : v);

async function checkHealth(health) {
  if (!health || health.type === "none") return null;
  try {
    if (health.type === "tcp") return await portAnswers(health.port, health.host ?? "127.0.0.1");
    if (health.type === "http") {
      const r = await fetch(health.url, { signal: AbortSignal.timeout(health.timeoutMs ?? 2000) });
      return health.expectStatus ? r.status === health.expectStatus : r.status < 500;
    }
    if (health.type === "custom") return Boolean(await health.check());
  } catch {
    return false;
  }
  return null;
}

export class Child {
  constructor(spec, { logDir, redact = (s) => s, logger }) {
    this.spec = spec;
    this.name = spec.name;
    this.logger = logger;
    this.redact = redact;
    this.log = logDir ? new RotatingLog(path.join(logDir, `${spec.name}.log`), { redact }) : null;
    const r = spec.restart ?? {};
    this.policy = r.policy ?? "always";
    this.backoff = new Backoff({ steps: r.backoffMs ?? DEFAULT_BACKOFF_MS, resetAfterMs: r.resetAfterMs ?? DEFAULT_RESET_AFTER_MS });
    this.proc = null;
    this.pid = null;
    this.state = "idle"; // idle | starting | running | waiting | skipped | stopped | failed | disabled | gated
    this.note = "";
    this.startedAt = null;
    this.starts = 0;
    this.restarts = 0;
    this.lastExit = null;
    this.nextStartAt = 0;
    this.healthy = null;
    this.lastHealthAt = null;
    this.precheckAt = 0;
    this.stopping = false;
    this.pendingRestartDelay = null;
    this.command = null;
    this.argsShown = null;
  }

  setRedactor(redact) {
    this.redact = redact;
    this.log?.setRedactor(redact);
  }

  write(line) {
    this.log?.write(line);
  }

  isRunning() {
    return this.proc !== null;
  }

  enabled() {
    return val(this.spec.enabled ?? true) !== false;
  }

  /** Starts the program now. */
  start() {
    if (this.proc) return;
    const command = val(this.spec.command);
    const args = val(this.spec.args ?? []) ?? [];
    const env = { ...process.env, PATH: childPath(), ...(val(this.spec.env) ?? {}) };
    this.command = command;
    this.argsShown = this.redact([command, ...args].join(" "));
    this.state = "starting";
    this.note = "";
    this.healthy = null;
    this.stopping = false;
    this.starts += 1;
    this.write(`--- starting: ${this.argsShown}`);
    let proc;
    this.startedAt = Date.now();
    try {
      proc = spawn(command, args, { cwd: this.spec.cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      this.onSpawnError(err);
      return;
    }
    this.proc = proc;
    this.pid = proc.pid ?? null;
    this.backoff.started(this.startedAt);
    const out = lineSplitter((l) => this.onLine(l, "out"));
    const errS = lineSplitter((l) => this.onLine(l, "err"));
    proc.stdout.on("data", (c) => out.push(c));
    proc.stderr.on("data", (c) => errS.push(c));
    // 'error' (could not start) and 'exit' can both fire; handle the end exactly once.
    let ended = false;
    proc.once("error", (err) => {
      if (ended || this.proc !== proc) return;
      if (proc.pid && proc.exitCode === null && proc.signalCode === null && err.code !== "ENOENT") return;
      ended = true;
      this.onSpawnError(err);
    });
    proc.once("exit", (code, signal) => {
      out.flush();
      errS.flush();
      if (ended) return;
      ended = true;
      this.onExit(code, signal);
    });
    if (this.pid) {
      this.state = "running";
      this.logger?.info(`${this.name} started (pid ${this.pid})`);
      try {
        this.spec.onStart?.(this);
      } catch (err) {
        this.logger?.warn(`${this.name} onStart failed`, String(err?.message ?? err));
      }
    }
  }

  onLine(line, stream) {
    let hide = false;
    try {
      hide = this.spec.onLine?.(line, stream, this) === true;
    } catch {
      hide = false;
    }
    if (!hide) this.write(stream === "err" ? `! ${line}` : line);
  }

  onSpawnError(err) {
    const msg = err.code === "ENOENT" ? "the program was not found" : String(err.message ?? err);
    this.write(`--- could not start: ${msg}`);
    this.logger?.error(`${this.name} could not be started: ${msg}`);
    this.onExit(null, null, msg);
  }

  onExit(code, signal, spawnError) {
    const now = Date.now();
    const ranMs = this.startedAt ? now - this.startedAt : 0;
    this.proc = null;
    const pid = this.pid;
    this.pid = null;
    this.healthy = null;
    this.lastExit = { code, signal, at: now, ranMs, error: spawnError ?? null };
    try {
      this.spec.onExit?.(this, code, signal);
    } catch {
      // hooks must not break the supervisor
    }
    if (this.stopping) {
      this.state = "stopped";
      this.write(`--- stopped (pid ${pid})`);
      return;
    }
    const how = spawnError ? spawnError : signal ? `signal ${signal}` : `exit code ${code}`;
    if (this.pendingRestartDelay !== null) {
      const d = this.pendingRestartDelay;
      this.pendingRestartDelay = null;
      this.nextStartAt = now + d;
      this.state = "waiting";
      this.note = `restarting${this.restartReason ? `: ${this.restartReason}` : ""}`;
      this.restarts += 1;
      this.write(`--- ended (${how}) for a planned restart`);
      return;
    }
    const failed = spawnError || signal || code !== 0;
    if (this.policy === "never" || (this.policy === "on-failure" && !failed)) {
      this.state = failed ? "failed" : "stopped";
      this.note = `ended (${how})`;
      this.write(`--- ended (${how}); not restarted (policy ${this.policy})`);
      this.logger?.warn(`${this.name} ended (${how}); not restarted`);
      return;
    }
    const delay = this.backoff.exited(now);
    this.nextStartAt = now + delay;
    this.state = "waiting";
    this.restarts += 1;
    this.note = `ended (${how}); starting again in ${Math.round(delay / 1000)} s`;
    this.write(`--- ended (${how}) after ${Math.round(ranMs / 1000)} s; starting again in ${Math.round(delay / 1000)} s`);
    this.logger?.warn(`${this.name} ${this.note}`);
  }

  /** Stops the program (whole process group) and keeps it stopped. */
  async stop(reason = "stop requested") {
    this.stopping = true;
    this.nextStartAt = Infinity;
    if (this.proc && this.pid) {
      this.write(`--- stopping: ${reason}`);
      await stopTree(this.pid, { timeoutMs: this.spec.stopTimeoutMs ?? 5000 });
      // Wait for our 'exit' handler so the state is final.
      for (let i = 0; i < 30 && this.proc; i++) await new Promise((r) => setTimeout(r, 50));
    }
    this.state = "stopped";
  }

  /** Planned restart: stop now, start again after delayMs, without counting a failure. */
  async restart({ delayMs = 0, reason = "" } = {}) {
    this.restartReason = reason;
    if (!this.proc) {
      this.nextStartAt = Date.now() + delayMs;
      this.state = "waiting";
      this.note = `restarting${reason ? `: ${reason}` : ""}`;
      return;
    }
    this.pendingRestartDelay = delayMs;
    this.write(`--- restarting: ${reason}`);
    this.logger?.info(`${this.name} restarting: ${reason}`);
    await stopTree(this.pid, { timeoutMs: this.spec.stopTimeoutMs ?? 5000 });
  }

  /** Lets a stopped/disabled child be started again by the supervisor. */
  allowStart() {
    this.stopping = false;
    if (this.nextStartAt === Infinity) this.nextStartAt = 0;
  }

  status(now = Date.now()) {
    return {
      name: this.name,
      description: this.spec.description ?? "",
      state: this.state,
      note: this.note,
      pid: this.pid,
      command: this.argsShown,
      startedAt: this.startedAt && this.proc ? this.startedAt : null,
      uptimeMs: this.startedAt && this.proc ? now - this.startedAt : null,
      starts: this.starts,
      restarts: this.restarts,
      lastExit: this.lastExit,
      nextStartInMs: this.state === "waiting" && Number.isFinite(this.nextStartAt) ? Math.max(0, this.nextStartAt - now) : null,
      healthy: this.healthy,
      lastHealthAt: this.lastHealthAt,
      ...(this.spec.extraStatus ? { extra: this.spec.extraStatus(this) } : {}),
    };
  }
}

export class Supervisor {
  constructor({ logDir, redact, logger, tickMs = 1000, healthEveryMs = 5000, precheckEveryMs = 15000 }) {
    this.logDir = logDir;
    this.redact = redact ?? ((s) => s);
    this.logger = logger;
    this.tickMs = tickMs;
    this.healthEveryMs = healthEveryMs;
    this.precheckEveryMs = precheckEveryMs;
    this.children = [];
    this.timer = null;
    this.ticking = false;
    this.stopped = false;
  }

  add(spec) {
    if (this.children.some((c) => c.name === spec.name)) throw new Error(`two services are called ${spec.name}`);
    const child = new Child(spec, { logDir: this.logDir, redact: this.redact, logger: this.logger });
    this.children.push(child);
    return child;
  }

  get(name) {
    return this.children.find((c) => c.name === name) ?? null;
  }

  start() {
    this.stopped = false;
    this.timer = setInterval(() => this.tick(), this.tickMs);
    this.tick();
  }

  async tick() {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    try {
      const now = Date.now();
      for (const c of this.children) await this.tickChild(c, now);
    } catch (err) {
      this.logger?.error("supervisor tick failed", String(err?.stack ?? err));
    } finally {
      this.ticking = false;
    }
  }

  async tickChild(c, now) {
    if (this.stopped) return;
    if (!c.enabled()) {
      if (c.isRunning()) await c.stop("switched off");
      c.state = "disabled";
      return;
    }
    const gate = c.spec.gate ? c.spec.gate() : { open: true };
    if (!gate.open) {
      if (c.isRunning()) {
        await c.stop(gate.reason ?? "not needed now");
      }
      c.state = "gated";
      c.note = gate.reason ?? "";
      c.allowStart();
      return;
    }
    if (c.isRunning()) {
      c.backoff.tick(now);
      if (c.spec.health && (c.lastHealthAt === null || now - c.lastHealthAt >= this.healthEveryMs)) {
        c.lastHealthAt = now;
        const h = await checkHealth(c.spec.health);
        if (h !== null) c.healthy = h;
      }
      return;
    }
    if (c.state === "stopped" && c.stopping) return;
    if (c.state === "failed" || (c.state === "stopped" && c.policy !== "always")) return;
    if (c.state === "gated" || c.state === "disabled") c.state = "idle";
    if (now < c.nextStartAt) return;
    if (c.spec.precheck) {
      if (c.state === "skipped" && now - c.precheckAt < this.precheckEveryMs) return;
      c.precheckAt = now;
      let pre;
      try {
        pre = await c.spec.precheck();
      } catch (err) {
        pre = { skip: true, note: `check failed: ${err.message}` };
      }
      if (pre?.skip) {
        if (c.state !== "skipped" || c.note !== pre.note) this.logger?.info(`${c.name}: ${pre.note ?? "not started"}`);
        c.state = "skipped";
        c.note = pre.note ?? "";
        if (pre.healthy !== undefined) c.healthy = pre.healthy;
        return;
      }
    }
    c.start();
  }

  /** Stops every child, last added first, and stops ticking. */
  async stopAll(order) {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const list = order ? order.map((n) => this.get(n)).filter(Boolean) : [...this.children].reverse();
    const rest = this.children.filter((c) => !list.includes(c)).reverse();
    for (const c of [...list, ...rest]) {
      if (c.isRunning()) await c.stop("the frame is stopping");
      else c.state = c.state === "skipped" ? "skipped" : "stopped";
    }
  }

  status() {
    const now = Date.now();
    return this.children.map((c) => c.status(now));
  }

  /** PIDs and command lines, for frame stop to clean up after a crash. */
  recordedPids() {
    return this.children.filter((c) => c.pid).map((c) => ({ name: c.name, pid: c.pid, command: c.command }));
  }
}
