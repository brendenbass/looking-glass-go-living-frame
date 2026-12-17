import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UsageLedger } from "../src/ledger.ts";
import { CerebrasClient } from "../src/modelClient.ts";
import type { FetchLike } from "../src/modelClient.ts";
import { BENCH_MAX_N, benchBodies, benchMain, parseBenchArgs, runBench, summarize, worstCaseBenchCostUsd } from "../tools/bench.ts";
import { GOOD_MODEL_JSON, cleanupTmp, completion, fakeModelServer, makeTmpDir, reply, testConfig } from "./helpers.ts";

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(() => cleanupTmp(dir));

describe("bench tool (never touches the network in tests)", () => {
  it("requires --yes, defaults to 10 and refuses more than 50", () => {
    expect(parseBenchArgs([])).toEqual({ ok: true, n: 10, yes: false });
    expect(parseBenchArgs(["--yes"])).toEqual({ ok: true, n: 10, yes: true });
    expect(parseBenchArgs(["--yes", "--n", "50"])).toEqual({ ok: true, n: 50, yes: true });
    expect(parseBenchArgs(["--yes", "--n", String(BENCH_MAX_N + 1)]).ok).toBe(false);
    expect(parseBenchArgs(["--n", "0"]).ok).toBe(false);
    expect(parseBenchArgs(["--force"]).ok).toBe(false);
  });

  it("is not wired into install or test scripts", () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", "package.json"), "utf8"));
    for (const [name, cmd] of Object.entries(pkg.scripts as Record<string, string>)) {
      if (name !== "bench") expect(cmd, name).not.toContain("bench");
    }
    for (const hook of ["preinstall", "install", "postinstall", "prepare", "pretest", "posttest"]) expect(pkg.scripts[hook]).toBeUndefined();
  });

  it("the command prints the count and cost first, then refuses without --yes (fetch never called)", async () => {
    const out: string[] = [];
    const err: string[] = [];
    let fetched = 0;
    const neverFetch: FetchLike = async () => {
      fetched++;
      throw new Error("must not be called");
    };
    const env = { CEREBRAS_API_KEY: "csk-bench-refusal-test-0000" };
    const code = await benchMain([], { env, fetch: neverFetch, out: (l) => out.push(l), err: (l) => err.push(l), rootDir: dir });
    expect(code).toBe(1);
    expect(out[0]).toMatch(/^Bench plan: 10 request\(s\) to gpt-oss-120b/);
    expect(out[1]).toMatch(/^Estimated cost: at most \$0\.0\d{3}/);
    expect(out.join("\n")).toMatch(/Refusing to run without --yes/);
    expect(await benchMain(["--yes", "--n", "51"], { env, fetch: neverFetch, out: (l) => out.push(l), err: (l) => err.push(l), rootDir: dir })).toBe(2);
    expect(await benchMain(["--yes"], { env: {}, fetch: neverFetch, out: (l) => out.push(l), err: (l) => err.push(l), rootDir: dir })).toBe(1);
    expect(err.join("\n")).toMatch(/CEREBRAS_API_KEY is not set/);
    expect(fetched).toBe(0);
    expect(fs.existsSync(path.join(dir, "data", "usage.json"))).toBe(false);
  });

  it("estimates a small worst-case cost for the default run", () => {
    const config = testConfig(dir);
    const bodies = benchBodies(10, config, "KID. CAT.", Date.now());
    expect(bodies).toHaveLength(10);
    const worst = worstCaseBenchCostUsd(bodies, config);
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThan(0.01);
  });

  it("percentiles use nearest rank", () => {
    expect(summarize([300, 100, 200, 400, 500, 600, 700, 800, 900, 1000])).toEqual({ median: 500, p95: 1000, min: 100, max: 1000 });
    expect(summarize([42])).toMatchObject({ median: 42, p95: 42 });
  });

  it("runs against a fake server through the shared ledger and stops at the daily cap", async () => {
    const server = await fakeModelServer(reply(200, completion(GOOD_MODEL_JSON)));
    const config = testConfig(dir);
    config.limits = { ...config.limits, maxRequestsPerDay: 3, maxRequestsPerMinute: 100 };
    const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: config.limits });
    const client = new CerebrasClient({ apiKey: "csk-bench-test-000000", fetch: globalThis.fetch as unknown as FetchLike, limits: config.limits, ledger, endpoint: server.url });
    const out: string[] = [];
    const r = await runBench({ bodies: benchBodies(5, config, "KID. CAT.", Date.now()), client, ledger, config, out: (l) => out.push(l), sleep: async () => {} });
    await server.close();
    expect(server.requests).toHaveLength(3);
    expect(r.ok).toBe(3);
    expect(r.validBeats).toBe(3);
    expect(r.stoppedBecause).toMatch(/daily request cap/);
    expect(ledger.today().requests).toBe(3);
  });
});
