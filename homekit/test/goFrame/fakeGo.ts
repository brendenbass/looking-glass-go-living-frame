/**
 * A pretend Go behind a fake transport: it recognises the two kinds of script (status, switch)
 * and answers in their format from a small model the test controls. Nothing runs, nothing leaves
 * the process. The real scripts are run by bash against a scratch folder in goLink.test.ts.
 */
import type { Dpms, FileWord, PlayerState, RunResult, Transport } from "../../src/goFrame/goLink.ts";

export interface FakeGoModel {
  file: FileWord;
  dpms: Dpms | "unknown";
  player: PlayerState;
  /** ssh cannot connect (exit 255). */
  reachable: boolean;
  /** The player follows the file (the screen switches). */
  follows: boolean;
  /** The run directory exists (else WRITE-FAIL no-runtime-dir). */
  runDir: boolean;
}

export function fakeGo(initial: Partial<FakeGoModel> = {}) {
  const model: FakeGoModel = { file: "missing", dpms: "On", player: "running", reachable: true, follows: true, runDir: true, ...initial };
  const calls: { kind: "status" | "write-off" | "write-on" | "unknown"; timeoutMs: number; script: string }[] = [];
  /** Replaces the next answer (one-shot), for odd cases: a time-out, garbage. */
  let override: ((script: string) => RunResult) | null = null;
  /** Holds every answer until released (to test overlapping reads and switches). */
  let gate: Promise<void> | null = null;

  const answer = (script: string): RunResult => {
    if (override) {
      const o = override;
      override = null;
      return o(script);
    }
    if (!model.reachable) return { code: 255, stdout: "", stderr: "ssh: connect to host lkg.local port 22: Operation timed out\n", timedOut: false };
    if (script.includes("GOFRAME-STATUS v1")) {
      return { code: 0, stdout: `GOFRAME-STATUS v1\nFILE ${model.file}\nDPMS ${model.dpms}\nPLAYER ${model.player}\nGOFRAME-END\n`, stderr: "", timedOut: false };
    }
    const m = /^WANT=(off|on)$/m.exec(script);
    if (m) {
      const want = m[1] as "off" | "on";
      const expect: Dpms = want === "off" ? "Off" : "On";
      if (!model.runDir) return { code: 3, stdout: "WRITE-FAIL no-runtime-dir\n", stderr: "", timedOut: false };
      model.file = want;
      if (model.follows || model.dpms === expect) {
        model.dpms = expect;
        return { code: 0, stdout: `WRITE-OK ${want} ${expect} 3\n`, stderr: "", timedOut: false };
      }
      model.file = "on";
      return { code: 5, stdout: `WRITE-NOMATCH ${want} ${model.dpms} reverted\n`, stderr: "", timedOut: false };
    }
    return { code: 2, stdout: "", stderr: "bash: unexpected script\n", timedOut: false };
  };

  const transport: Transport = {
    describe: "fake Go",
    run: async (script, { timeoutMs }) => {
      const kind = script.includes("GOFRAME-STATUS v1") ? "status" : /^WANT=off$/m.test(script) ? "write-off" : /^WANT=on$/m.test(script) ? "write-on" : "unknown";
      calls.push({ kind, timeoutMs, script });
      if (gate) await gate;
      await new Promise((r) => setImmediate(r));
      return answer(script);
    },
  };

  return {
    model,
    calls,
    transport,
    set: (m: Partial<FakeGoModel>) => Object.assign(model, m),
    once: (fn: (script: string) => RunResult) => {
      override = fn;
    },
    /** Holds answers until the returned function is called. */
    hold: () => {
      let release: () => void = () => {};
      gate = new Promise<void>((r) => {
        release = () => {
          gate = null;
          r();
        };
      });
      return release;
    },
  };
}
