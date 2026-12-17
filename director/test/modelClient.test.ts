import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../src/config.ts";
import type { SpendingLimits } from "../src/config.ts";
import { UsageLedger } from "../src/ledger.ts";
import { createLogger } from "../src/log.ts";
import { CerebrasClient } from "../src/modelClient.ts";
import type { FetchLike } from "../src/modelClient.ts";
import { buildMessages, buildRequestBody } from "../src/prompt.ts";
import { GOOD_MODEL_JSON, cleanupTmp, completion, fakeModelServer, makeTmpDir, reply, stageOf } from "./helpers.ts";

const KEY = "csk-unit-test-key-0123456789";
let dir: string;
let server: Awaited<ReturnType<typeof fakeModelServer>>;

beforeEach(async () => {
  dir = makeTmpDir();
  server = await fakeModelServer(reply(200, completion(GOOD_MODEL_JSON)));
});
afterEach(async () => {
  await server.close();
  cleanupTmp(dir);
});

const body = () =>
  buildRequestBody(
    buildMessages({ event: { type: "gesture", ts: 1, gesture: "wave", person: { id: 1, angleDeg: 0, facing: true } }, now: new Date(), stage: stageOf("awake"), recentBeats: [], characterSheet: "A shy ghost cat." }),
    { maxOutputTokens: 200, reasoningFormat: "hidden" },
  );

function makeClient(limits: Partial<SpendingLimits> = {}, fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike) {
  const L = { ...DEFAULT_LIMITS, ...limits };
  const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: L });
  const client = new CerebrasClient({ apiKey: KEY, fetch: fetchImpl, limits: L, ledger, endpoint: server.url });
  return { client, ledger };
}

describe("Cerebras client (against an in-process fake server)", () => {
  it("sends one non-streaming request with the bearer key and the documented body", async () => {
    const { client, ledger } = makeClient();
    const res = await client.complete(body());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(JSON.parse(res.content)).toEqual(JSON.parse(GOOD_MODEL_JSON));
      expect(res.usage).toEqual({ inputTokens: 420, outputTokens: 90, reasoningTokens: 30 });
      expect(res.finishReason).toBe("stop");
      expect(res.serverTotalTimeS).toBe(0.21);
    }
    expect(server.requests).toHaveLength(1);
    const sent = server.requests[0]!;
    expect(sent.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(sent.headers["content-type"]).toBe("application/json");
    const parsed = JSON.parse(sent.body);
    expect(parsed).toMatchObject({ model: "gpt-oss-120b", stream: false, max_completion_tokens: 200, reasoning_effort: "low", reasoning_format: "hidden" });
    expect(parsed.response_format.type).toBe("json_schema");
    expect(ledger.today()).toMatchObject({ requests: 1, inputTokens: 420, outputTokens: 90, chargedAtEstimate: 0 });
  });

  it("times out, does not retry, and charges the worst case", async () => {
    server.setHandler(() => {
      /* never answers */
    });
    const { client, ledger } = makeClient({ requestTimeoutMs: 300 });
    const res = await client.complete(body());
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe("timeout");
      expect(res.attempts).toBe(1);
      expect(res.latencyMs).toBeLessThan(2000);
    }
    expect(server.requests).toHaveLength(1);
    expect(ledger.today()).toMatchObject({ requests: 1, chargedAtEstimate: 1, outputTokens: 200 });
  });

  it("4xx: no retry, no cost", async () => {
    server.setHandler(reply(400, JSON.stringify({ message: "response_format not supported", type: "invalid_request_error" })));
    const { client, ledger } = makeClient();
    const res = await client.complete(body());
    expect(res.ok === false && res.kind).toBe("http_4xx");
    if (!res.ok) expect(res.message).toMatch(/HTTP 400: response_format not supported/);
    expect(server.requests).toHaveLength(1);
    expect(ledger.today()).toMatchObject({ requests: 1, estimatedCostUsd: 0 });
  });

  it("when the prompt holds a person's words, error bodies and network details are withheld", async () => {
    server.setHandler(reply(400, JSON.stringify({ message: "could not parse: hello little ghost" })));
    const lines: string[] = [];
    const L = DEFAULT_LIMITS;
    const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: L });
    const logger = createLogger({ sink: (l) => lines.push(l) });
    const client = new CerebrasClient({ apiKey: KEY, fetch: globalThis.fetch as unknown as FetchLike, limits: L, ledger, endpoint: server.url, logger });
    const res = await client.complete(body(), { containsPersonalText: true });
    expect(res.ok === false && res.message).toBe("HTTP 400: [details withheld: request contained a heard phrase]");
    const flaky: FetchLike = async () => {
      throw Object.assign(new TypeError("failed near 'hello little ghost'"), { cause: { code: "ECONNRESET" } });
    };
    const c2 = new CerebrasClient({ apiKey: KEY, fetch: flaky, limits: L, ledger, endpoint: server.url, logger });
    const r2 = await c2.complete(body(), { containsPersonalText: true });
    expect(r2.ok === false && r2.message).toMatch(/^network error \(ECONNRESET\): \[details withheld/);
    expect(lines.join("\n")).not.toContain("little ghost");
    // Without personal text the details are kept, as before.
    const r3 = await client.complete(body());
    expect(r3.ok === false && r3.message).toMatch(/could not parse/);
  });

  it("429 is reported as rate_limited and not retried", async () => {
    server.setHandler(reply(429, JSON.stringify({ error: { message: "Too many requests" } })));
    const { client } = makeClient();
    const res = await client.complete(body());
    expect(res.ok === false && res.kind).toBe("rate_limited");
    expect(server.requests).toHaveLength(1);
  });

  it("5xx: no retry, worst case charged", async () => {
    server.setHandler(reply(503, "Service Unavailable"));
    const { client, ledger } = makeClient();
    const res = await client.complete(body());
    expect(res.ok === false && res.kind).toBe("http_5xx");
    expect(server.requests).toHaveLength(1);
    expect(ledger.today().chargedAtEstimate).toBe(1);
  });

  it("200 with a body that is not JSON is a bad_response", async () => {
    server.setHandler(reply(200, "<html>oops</html>"));
    const { client } = makeClient();
    const res = await client.complete(body());
    expect(res.ok === false && res.kind).toBe("bad_response");
  });

  it("200 with model content that is not JSON is passed on for validation (and rejected there)", async () => {
    server.setHandler(reply(200, completion("Sure! The kid waves.")));
    const { client } = makeClient();
    const res = await client.complete(body());
    expect(res.ok && res.content).toBe("Sure! The kid waves.");
  });

  it("network error: exactly one retry", async () => {
    let calls = 0;
    const flaky: FetchLike = async (url, init) => {
      calls++;
      if (calls === 1) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
      return (globalThis.fetch as unknown as FetchLike)(url, init);
    };
    const { client, ledger } = makeClient({}, flaky);
    const res = await client.complete(body());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.attempts).toBe(2);
    expect(calls).toBe(2);
    // The reset attempt may have reached the API, so it stays counted at worst case.
    expect(ledger.today()).toMatchObject({ requests: 2, chargedAtEstimate: 1 });
  });

  it("network error twice: gives up after the single retry", async () => {
    let calls = 0;
    const down: FetchLike = async () => {
      calls++;
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    };
    const { client, ledger } = makeClient({}, down);
    const res = await client.complete(body());
    expect(res.ok === false && res.kind).toBe("network");
    expect(calls).toBe(2);
    // DNS failures never reach the API: refunded.
    expect(ledger.today()).toMatchObject({ requests: 0, estimatedCostUsd: 0 });
  });

  it("refuses to send when a limit is reached, and the retry also obeys limits", async () => {
    const { client } = makeClient({ maxRequestsPerDay: 0 });
    const res = await client.complete(body());
    expect(res.ok === false && res.kind).toBe("limit");
    expect(server.requests).toHaveLength(0);

    let calls = 0;
    const flaky: FetchLike = async () => {
      calls++;
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
    };
    const c2 = makeClient({ maxRequestsPerMinute: 1 }, flaky);
    const r2 = await c2.client.complete(body());
    expect(calls).toBe(1);
    expect(r2.ok === false && r2.kind).toBe("limit");
  });

  it("refuses any endpoint other than Cerebras or a local test server", () => {
    const L = DEFAULT_LIMITS;
    const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: L });
    expect(() => new CerebrasClient({ apiKey: KEY, fetch: globalThis.fetch as unknown as FetchLike, limits: L, ledger, endpoint: "https://example.com/v1/chat/completions" })).toThrow();
    expect(() => new CerebrasClient({ apiKey: "  ", fetch: globalThis.fetch as unknown as FetchLike, limits: L, ledger })).toThrow();
  });
});
