import { CEREBRAS_ENDPOINT } from "./config.ts";
import type { SpendingLimits } from "./config.ts";
import type { UsageLedger, SettleOutcome } from "./ledger.ts";
import { redact, silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";
import type { ChatRequestBody } from "./prompt.ts";
import { worstCaseInputTokens } from "./prompt.ts";

/** The subset of `fetch` the client uses, so tests can inject a fake. */
export type FetchLike = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ status: number; text(): Promise<string> }>;

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
}

export type ModelCallResult =
  | {
      ok: true;
      content: string;
      finishReason?: string;
      usage?: ModelUsage;
      /** Cerebras's own time_info.total_time in seconds, when present. */
      serverTotalTimeS?: number;
      latencyMs: number;
      attempts: number;
    }
  | {
      ok: false;
      /** "cancelled": the caller said stop (AI mode switched off) before or during the request. */
      kind: "limit" | "timeout" | "network" | "rate_limited" | "http_4xx" | "http_5xx" | "bad_response" | "cancelled";
      status?: number;
      message: string;
      latencyMs: number;
      attempts: number;
    };

/** Error codes that mean the TCP connection never opened, so the request cannot have run. */
const NOT_SENT_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "ENETDOWN"]);

const LOCAL_TEST_ENDPOINT = /^http:\/\/127\.0\.0\.1:\d+\//;

function errorCode(err: unknown): string | undefined {
  const cause = (err as { cause?: { code?: unknown } })?.cause;
  if (cause && typeof cause.code === "string") return cause.code;
  const code = (err as { code?: unknown })?.code;
  return typeof code === "string" ? code : undefined;
}

/** Pulls a short human message out of an OpenAI-style error body without trusting its shape. */
function errorMessage(body: string): string {
  try {
    const data = JSON.parse(body) as { error?: { message?: unknown }; message?: unknown };
    const m = data?.error?.message ?? data?.message;
    if (typeof m === "string") return m.slice(0, 200);
  } catch {
    // not JSON
  }
  return body.slice(0, 200);
}

/**
 * One non-streaming chat completion per call against Cerebras.
 *
 * Spending rules enforced here:
 * - every attempt is reserved in the ledger at worst-case cost before it is sent, and refused
 *   when any limit would be exceeded;
 * - each attempt is aborted after `requestTimeoutMs`;
 * - at most one retry, and only after a network error (no HTTP response). Timeouts, 4xx and 5xx
 *   are never retried.
 */
export class CerebrasClient {
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;
  private readonly endpoint: string;
  private readonly limits: SpendingLimits;
  private readonly ledger: UsageLedger;
  private readonly logger: Logger;
  private readonly now: () => number;

  constructor(opts: {
    apiKey: string;
    fetch: FetchLike;
    limits: SpendingLimits;
    ledger: UsageLedger;
    logger?: Logger;
    now?: () => number;
    /** Tests only: a fake server on 127.0.0.1. Any other value is refused so the key cannot go elsewhere. */
    endpoint?: string;
  }) {
    const endpoint = opts.endpoint ?? CEREBRAS_ENDPOINT;
    if (endpoint !== CEREBRAS_ENDPOINT && !LOCAL_TEST_ENDPOINT.test(endpoint)) {
      throw new Error("model endpoint must be the Cerebras API or a local test server");
    }
    if (opts.apiKey.trim() === "") throw new Error("missing API key");
    this.apiKey = opts.apiKey.trim();
    this.fetchImpl = opts.fetch;
    this.endpoint = endpoint;
    this.limits = opts.limits;
    this.ledger = opts.ledger;
    this.logger = opts.logger ?? silentLogger;
    this.now = opts.now ?? Date.now;
  }

  /**
   * `containsPersonalText`: the prompt carries a person's words (a heard phrase). Error bodies
   * and network error details could echo the request, so in that case they are never logged or
   * returned; only status codes and error codes are.
   *
   * `mayStart`: asked before every attempt (the first and the one retry); false means nothing is
   * sent. `signal`: aborting it drops a request in flight. The director uses both for AI mode.
   */
  async complete(
    body: ChatRequestBody,
    opts: { containsPersonalText?: boolean; signal?: AbortSignal; mayStart?: () => boolean } = {},
  ): Promise<ModelCallResult> {
    const started = this.now();
    const inputEstimate = worstCaseInputTokens(body);
    const payload = JSON.stringify(body);
    const elapsed = () => this.now() - started;
    const personal = opts.containsPersonalText === true;
    const detail = (text: string) => (personal ? "[details withheld: request contained a heard phrase]" : text);
    const outside = opts.signal;

    for (let attempt = 1; attempt <= 2; attempt++) {
      if (outside?.aborted || (opts.mayStart && !opts.mayStart())) {
        return { ok: false, kind: "cancelled", message: "not sent: AI mode is off", latencyMs: elapsed(), attempts: attempt - 1 };
      }
      let reserved;
      try {
        reserved = this.ledger.reserve(inputEstimate, body.max_completion_tokens);
      } catch (err) {
        return { ok: false, kind: "limit", message: `usage ledger not writable: ${(err as Error).message}`, latencyMs: elapsed(), attempts: attempt - 1 };
      }
      if (!reserved.ok) return { ok: false, kind: "limit", message: reserved.reason, latencyMs: elapsed(), attempts: attempt - 1 };
      const reservation = reserved.reservation;
      const settle = (outcome: SettleOutcome) => {
        try {
          this.ledger.settle(reservation, outcome);
        } catch (err) {
          this.logger.error("could not settle usage ledger", err);
        }
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.limits.requestTimeoutMs);
      const cancel = () => controller.abort();
      outside?.addEventListener("abort", cancel, { once: true });
      let status: number;
      let text: string;
      try {
        const res = await this.fetchImpl(this.endpoint, {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
          body: payload,
          signal: controller.signal,
        });
        status = res.status;
        text = await res.text();
      } catch (err) {
        clearTimeout(timer);
        outside?.removeEventListener("abort", cancel);
        if (outside?.aborted) {
          // Dropped by the caller (AI mode off). It may have reached the API: keep the worst case.
          settle({ kind: "estimate" });
          return { ok: false, kind: "cancelled", message: "dropped: AI mode was switched off", latencyMs: elapsed(), attempts: attempt };
        }
        if (controller.signal.aborted) {
          settle({ kind: "estimate" });
          this.logger.warn("model request timed out", { timeoutMs: this.limits.requestTimeoutMs, attempt });
          return { ok: false, kind: "timeout", message: `no response within ${this.limits.requestTimeoutMs} ms`, latencyMs: elapsed(), attempts: attempt };
        }
        const code = errorCode(err);
        settle(code && NOT_SENT_CODES.has(code) ? { kind: "not_sent" } : { kind: "estimate" });
        const message = redact(`network error${code ? ` (${code})` : ""}: ${detail((err as Error).message)}`, [this.apiKey]);
        this.logger.warn("model request failed", { message, attempt });
        if (attempt === 1) continue;
        return { ok: false, kind: "network", message, latencyMs: elapsed(), attempts: attempt };
      }
      clearTimeout(timer);
      outside?.removeEventListener("abort", cancel);

      if (status >= 200 && status < 300) {
        let data: {
          choices?: { message?: { content?: unknown }; finish_reason?: unknown }[];
          usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; completion_tokens_details?: { reasoning_tokens?: unknown } };
          time_info?: { total_time?: unknown };
        };
        try {
          data = JSON.parse(text);
        } catch {
          settle({ kind: "estimate" });
          return { ok: false, kind: "bad_response", status, message: "response body is not JSON", latencyMs: elapsed(), attempts: attempt };
        }
        const u = data?.usage;
        let usage: ModelUsage | undefined;
        if (u && typeof u.prompt_tokens === "number" && typeof u.completion_tokens === "number") {
          usage = { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens };
          const r = u.completion_tokens_details?.reasoning_tokens;
          if (typeof r === "number") usage.reasoningTokens = r;
          settle({ kind: "actual", inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
        } else {
          settle({ kind: "estimate" });
        }
        const choice = data?.choices?.[0];
        const content = choice?.message?.content;
        const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : undefined;
        const serverTotal = data?.time_info?.total_time;
        if (typeof content !== "string") {
          return { ok: false, kind: "bad_response", status, message: `no message content (finish_reason ${finishReason ?? "missing"})`, latencyMs: elapsed(), attempts: attempt };
        }
        const result: ModelCallResult = { ok: true, content, latencyMs: elapsed(), attempts: attempt };
        if (finishReason !== undefined) result.finishReason = finishReason;
        if (usage) result.usage = usage;
        if (typeof serverTotal === "number") result.serverTotalTimeS = serverTotal;
        return result;
      }

      const message = redact(`HTTP ${status}: ${detail(errorMessage(text))}`, [this.apiKey]);
      if (status >= 400 && status < 500) {
        settle({ kind: "rejected" });
        this.logger.warn("model request rejected", { message });
        return { ok: false, kind: status === 429 ? "rate_limited" : "http_4xx", status, message, latencyMs: elapsed(), attempts: attempt };
      }
      settle({ kind: "estimate" });
      this.logger.warn("model server error", { message });
      return { ok: false, kind: "http_5xx", status, message, latencyMs: elapsed(), attempts: attempt };
    }
    // Unreachable: the loop always returns.
    return { ok: false, kind: "network", message: "unreachable", latencyMs: elapsed(), attempts: 2 };
  }
}
