import { afterEach, describe, expect, it } from "vitest";
import { DirectorLink, LinkError } from "../src/directorLink.ts";
import type { DirectorView } from "../src/directorLink.ts";
import { captureLogger, fakeWsFactory, waitFor } from "./helpers.ts";

const URL = "ws://127.0.0.1:8797";
let link: DirectorLink | null = null;
afterEach(() => {
  link?.stop();
  link = null;
});

function build(opts: { confirmTimeoutMs?: number; reconnectMs?: number[] } = {}) {
  const ws = fakeWsFactory();
  const views: DirectorView[] = [];
  const { logger, lines } = captureLogger();
  link = new DirectorLink({ url: URL, makeWs: ws.make, logger, onChange: (v) => views.push(v), confirmTimeoutMs: opts.confirmTimeoutMs ?? 300, reconnectMs: opts.reconnectMs ?? [20, 40] });
  return { link, ws, views, lines };
}

describe("director link", () => {
  it("only ever connects to 127.0.0.1", () => {
    expect(() => new DirectorLink({ url: "ws://192.168.1.5:8787" })).toThrow(/127\.0\.0\.1/);
    expect(() => new DirectorLink({ url: "ws://localhost:8787" })).toThrow(/127\.0\.0\.1/);
  });

  it("says hello as a tool, and counts as connected only once a status has arrived", () => {
    const { link, ws, views } = build();
    link.start();
    expect(ws.urls).toEqual([URL]);
    const s = ws.last();
    s.open();
    expect(s.sent).toEqual([{ kind: "hello", protocol: 4, role: "tool" }]);
    expect(link.view().connected).toBe(false);
    s.status({ aiMode: false, aiAvailable: true });
    expect(link.view()).toMatchObject({ connected: true, aiMode: false, aiAvailable: true });
    expect(views.at(-1)).toMatchObject({ connected: true });
  });

  it("an older director without the AI fields reads as AI off and not available", () => {
    const { link, ws } = build();
    link.start();
    ws.last().open();
    ws.last().status({});
    expect(link.view()).toMatchObject({ connected: true, aiMode: false, aiAvailable: false });
  });

  it("a switch succeeds only when a later status shows the new setting", async () => {
    const { link, ws } = build();
    link.start();
    const s = ws.last();
    s.open();
    s.status({ aiMode: false, aiAvailable: true });
    let done = false;
    const p = link.setAiMode(true).then(() => (done = true));
    expect(s.sent.at(-1)).toEqual({ kind: "command", command: { type: "ai", on: true } });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    s.status({ aiMode: false, aiAvailable: true }); // an unrelated status does not confirm it
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    s.status({ aiMode: true, aiAvailable: true });
    await p;
    expect(done).toBe(true);
    expect(link.view().aiMode).toBe(true);
  });

  it("On then Off before the first confirmation: both are sent in order, both resolve, and AI ends off", async () => {
    const { link, ws, views } = build();
    link.start();
    const s = ws.last();
    s.open();
    s.status({ aiMode: false, aiAvailable: true });
    const sentBefore = s.sent.length;
    const results: string[] = [];
    const on = link.setAiMode(true).then(() => results.push("on"), (e: unknown) => results.push(`on failed: ${String(e)}`));
    const off = link.setAiMode(false).then(() => results.push("off"), (e: unknown) => results.push(`off failed: ${String(e)}`));
    expect(s.sent.slice(sentBefore)).toEqual([
      { kind: "command", command: { type: "ai", on: true } },
      { kind: "command", command: { type: "ai", on: false } },
    ]);
    // The director handles them in order.
    s.status({ aiMode: true, aiAvailable: true });
    s.status({ aiMode: false, aiAvailable: true });
    await Promise.all([on, off]);
    expect(results.sort()).toEqual(["off", "on"]);
    expect(link.view().aiMode).toBe(false);
    expect(views.at(-1)).toMatchObject({ connected: true, aiMode: false });
  });

  it("Off then On before the first confirmation while on: both are sent in order, both resolve, and AI ends on", async () => {
    const { link, ws, views } = build();
    link.start();
    const s = ws.last();
    s.open();
    s.status({ aiMode: true, aiAvailable: true });
    const sentBefore = s.sent.length;
    const results: string[] = [];
    const off = link.setAiMode(false).then(() => results.push("off"), (e: unknown) => results.push(`off failed: ${String(e)}`));
    const on = link.setAiMode(true).then(() => results.push("on"), (e: unknown) => results.push(`on failed: ${String(e)}`));
    expect(s.sent.slice(sentBefore)).toEqual([
      { kind: "command", command: { type: "ai", on: false } },
      { kind: "command", command: { type: "ai", on: true } },
    ]);
    s.status({ aiMode: false, aiAvailable: true });
    s.status({ aiMode: true, aiAvailable: true });
    await Promise.all([on, off]);
    expect(results.sort()).toEqual(["off", "on"]);
    expect(link.view().aiMode).toBe(true);
    expect(views.at(-1)).toMatchObject({ connected: true, aiMode: true });
  });

  it("no confirming status in time: a timeout error", async () => {
    const { link, ws } = build({ confirmTimeoutMs: 80 });
    link.start();
    ws.last().open();
    ws.last().status({ aiMode: false, aiAvailable: true });
    const err = await link.setAiMode(true).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LinkError);
    expect((err as LinkError).reason).toBe("timeout");
  });

  it("the director's refusal is a refusal", async () => {
    const { link, ws } = build();
    link.start();
    ws.last().open();
    ws.last().status({ aiMode: false, aiAvailable: true });
    const p = link.setAiMode(true).catch((e: unknown) => e);
    ws.last().receive({ kind: "error", code: "ai_unavailable", message: "AI mode cannot be switched on: no CEREBRAS_API_KEY" });
    const err = (await p) as LinkError;
    expect(err.reason).toBe("refused");
    expect(err.message).toMatch(/no CEREBRAS_API_KEY/);
  });

  it("refused without asking when the status says AI mode is not available; the current state succeeds at once", async () => {
    const { link, ws } = build();
    link.start();
    ws.last().open();
    ws.last().status({ aiMode: false, aiAvailable: false, modelNote: "AI mode is off and cannot be switched on (no API key)" });
    const sentBefore = ws.last().sent.length;
    const err = (await link.setAiMode(true).catch((e: unknown) => e)) as LinkError;
    expect(err.reason).toBe("refused");
    expect(err.message).toMatch(/no API key/);
    await link.setAiMode(false);
    expect(ws.last().sent.length).toBe(sentBefore);
  });

  it("down: an error at once, and a switch in progress fails when the link drops", async () => {
    const { link, ws, lines } = build({ reconnectMs: [5000] });
    expect(((await link.setAiMode(true).catch((e: unknown) => e)) as LinkError).reason).toBe("down");
    link.start();
    ws.last().open();
    ws.last().status({ aiMode: false, aiAvailable: true });
    const p = link.setAiMode(true).catch((e: unknown) => e);
    ws.last().close();
    expect(((await p) as LinkError).reason).toBe("down");
    expect(link.view()).toEqual({ connected: false, aiMode: false, aiAvailable: false });
    expect(lines.join("\n")).toMatch(/director link down .*No Response/);
  });

  it("reconnects forever with backoff, and is up again after the next status", async () => {
    const { link, ws } = build({ reconnectMs: [20, 40] });
    link.start();
    ws.last().refuse();
    await waitFor(() => ws.sockets.length === 2);
    ws.last().refuse();
    await waitFor(() => ws.sockets.length === 3);
    ws.last().refuse();
    await waitFor(() => ws.sockets.length === 4);
    ws.last().open();
    ws.last().status({ aiMode: false, aiAvailable: true });
    expect(link.view().connected).toBe(true);
    ws.last().close();
    await waitFor(() => ws.sockets.length === 5);
  });

  it("stop() closes the link and stops reconnecting", async () => {
    const { link, ws } = build({ reconnectMs: [10] });
    link.start();
    ws.last().open();
    link.stop();
    await new Promise((r) => setTimeout(r, 50));
    expect(ws.sockets).toHaveLength(1);
    expect(link.view().connected).toBe(false);
  });
});
