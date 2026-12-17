import { describe, expect, it } from "vitest";
import { URL_PARAMS, applyUrlOverrides, defaultConfig } from "../src/config";
import { BlockedSocket, blockBridgeSocket, hashNumbers, isBridgeSocketUrl, stepsForFrame } from "../src/offline";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

describe("offline mode in the address (?offline=1, the loop maker)", () => {
  it("absent: the configuration is exactly the default, as before", () => {
    const { cfg, warnings } = parse("");
    expect(warnings).toEqual([]);
    expect(cfg).toEqual(defaultConfig());
    expect(cfg.offline).toBe(false);
  });

  it("absent: the kiosk address gives the same configuration as before (offline stays false)", () => {
    const { cfg, warnings } = parse("?kiosk=1&camFov=118&waveMinPx=10");
    expect(warnings).toEqual([]);
    expect(cfg.kiosk).toBe(true);
    expect(cfg.offline).toBe(false);
    expect(cfg.lookingGlass.inline).toBe("lenticular");
    expect(cfg.camera.autoStart).toBe(true);
    expect(cfg.director.enabled).toBe(true);
    expect(cfg.calibration).toBe("auto");
  });

  it("offline=0 changes nothing", () => {
    const { cfg, warnings } = parse("?offline=0");
    expect(warnings).toEqual([]);
    expect(cfg).toEqual(defaultConfig());
  });

  it("offline=1: no sensors, no director, no panel, the saved calibration, not kiosk", () => {
    const { cfg, warnings } = parse("?offline=1");
    expect(warnings).toEqual([]);
    expect(cfg.offline).toBe(true);
    expect(cfg.kiosk).toBe(false);
    expect(cfg.calibration).toBe("saved");
    expect(cfg.camera.autoStart).toBe(false);
    expect(cfg.microphone.autoStart).toBe(false);
    expect(cfg.director.enabled).toBe(false);
    expect(cfg.simulate).toBe(false);
    expect(cfg.debug.overlay).toBe(false);
    expect(cfg.lookingGlass.showLibraryPanel).toBe(false);
    // the scene itself is the live page's
    const d = defaultConfig();
    expect(cfg.cat.entry).toBe("ember");
    expect(cfg.lookingGlass.views).toBe(d.lookingGlass.views);
    expect(cfg.lookingGlass.depthiness).toBe(d.lookingGlass.depthiness);
    expect(cfg.lighting).toEqual(d.lighting);
    expect(cfg.backdrop).toBe(d.backdrop);
  });

  it("offline=1: the scene's own options still apply, in any order", () => {
    const { cfg, warnings } = parse("?views=48&inline=lenticular&offline=1&cat=ember");
    expect(warnings).toEqual([]);
    expect(cfg.offline).toBe(true);
    expect(cfg.lookingGlass.views).toBe("48");
    expect(cfg.lookingGlass.inline).toBe("lenticular");
  });

  it("offline=1 wins over kiosk and ignores sensors, the director, panels and other calibrations", () => {
    const { cfg, warnings } = parse("?kiosk=1&offline=1&camera=1&mic=1&director=1&simulate=1&debug=1&lgpanel=1&calibration=auto");
    expect(cfg.offline).toBe(true);
    expect(cfg.kiosk).toBe(false);
    expect(cfg.camera.autoStart).toBe(false);
    expect(cfg.microphone.autoStart).toBe(false);
    expect(cfg.director.enabled).toBe(false);
    expect(cfg.simulate).toBe(false);
    expect(cfg.debug.overlay).toBe(false);
    expect(cfg.lookingGlass.showLibraryPanel).toBe(false);
    expect(cfg.calibration).toBe("saved");
    expect(warnings).toEqual([
      "ignored kiosk=1 (offline mode)",
      "ignored camera=1 (offline mode)",
      "ignored mic=1 (offline mode)",
      "ignored director=1 (offline mode)",
      "ignored simulate=1 (offline mode)",
      "ignored debug=1 (offline mode)",
      "ignored lgpanel=1 (offline mode)",
      "ignored calibration=auto (offline mode)",
    ]);
  });

  it("is listed in the help", () => {
    expect(URL_PARAMS).toContain("offline=0|1");
  });
});

describe("offline clock: the cat's steps for a video frame", () => {
  it("30 frames a second is exactly two 1/60 s steps a frame", () => {
    for (const i of [0, 1, 2, 15, 299, 300, 10_000]) expect(stepsForFrame(i, 30)).toBe(2 * i);
  });

  it("60 is one step a frame; 24 takes the nearest step", () => {
    expect(stepsForFrame(7, 60)).toBe(7);
    expect([0, 1, 2, 3, 4].map((i) => stepsForFrame(i, 24))).toEqual([0, 3, 5, 8, 10]);
  });

  it("refuses nonsense", () => {
    expect(() => stepsForFrame(-1, 30)).toThrow(RangeError);
    expect(() => stepsForFrame(1, 0)).toThrow(RangeError);
    expect(() => stepsForFrame(Number.NaN, 30)).toThrow(RangeError);
  });
});

describe("offline: the cat-state fingerprint", () => {
  it("is stable, 8 hex digits, and changes with any value", () => {
    const a = hashNumbers([1, 2.5, -3, 0.1]);
    expect(a).toMatch(/^[0-9a-f]{8}$/);
    expect(hashNumbers([1, 2.5, -3, 0.1])).toBe(a);
    expect(hashNumbers([1, 2.5, -3, 0.10001])).not.toBe(a);
    expect(hashNumbers([2.5, 1, -3, 0.1])).not.toBe(a);
    // FNV-1a offset basis for no input
    expect(hashNumbers([])).toBe("811c9dc5");
  });
});

describe("offline: the Bridge socket is blocked", () => {
  class FakeWebSocket extends EventTarget {
    static made: string[] = [];
    readonly url: string;
    constructor(url: string | URL, _protocols?: string | string[]) {
      super();
      this.url = String(url);
      FakeWebSocket.made.push(this.url);
    }
  }

  const tick = () => new Promise((r) => setTimeout(r, 5));

  it("recognises Bridge's port only", () => {
    expect(isBridgeSocketUrl("ws://localhost:11222/driver")).toBe(true);
    expect(isBridgeSocketUrl("ws://127.0.0.1:8787")).toBe(false);
  });

  it("hands the library a socket that errors and closes at once, and leaves other sockets alone", async () => {
    FakeWebSocket.made = [];
    const win = { WebSocket: FakeWebSocket as unknown as new (url: string | URL, protocols?: string | string[]) => WebSocket };
    const restore = blockBridgeSocket(win);
    const bridge = new win.WebSocket("ws://localhost:11222/driver", ["rep.sp.nanomsg.org"]) as unknown as BlockedSocket;
    expect(bridge).toBeInstanceOf(BlockedSocket);
    const seen: string[] = [];
    bridge.onerror = () => seen.push("onerror");
    bridge.onclose = (e) => seen.push(`onclose ${(e as Event & { code: number }).code}`);
    bridge.addEventListener("error", () => seen.push("error"));
    bridge.addEventListener("close", () => seen.push("close"));
    expect(() => bridge.send()).toThrow();
    await tick();
    expect(seen).toEqual(["onerror", "error", "onclose 1006", "close"]);
    expect(bridge.readyState).toBe(3);
    expect(FakeWebSocket.made).toEqual([]);

    const other = new win.WebSocket("ws://127.0.0.1:8787");
    expect(other).toBeInstanceOf(FakeWebSocket);
    expect(FakeWebSocket.made).toEqual(["ws://127.0.0.1:8787"]);

    restore();
    expect(win.WebSocket).toBe(FakeWebSocket);
  });

  it("still works under the page's own Bridge observer (a subclass, as in lookingGlass.ts)", async () => {
    const win = { WebSocket: FakeWebSocket as unknown as new (url: string | URL, protocols?: string | string[]) => WebSocket };
    blockBridgeSocket(win);
    const Native = win.WebSocket;
    const states: string[] = [];
    class ObservedWebSocket extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (!String(url).includes(":11222")) return;
        states.push("connecting");
        this.addEventListener("error", () => states.push("unreachable"));
      }
    }
    const s = new ObservedWebSocket("ws://localhost:11222/driver");
    expect(s).toBeInstanceOf(BlockedSocket);
    await tick();
    expect(states).toEqual(["connecting", "unreachable"]);
  });
});
