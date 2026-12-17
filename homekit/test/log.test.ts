import { describe, expect, it } from "vitest";
import { LIVELY_SHOWN_AS, ROWS, checkRows } from "../src/rows.ts";
import type { Row } from "../src/rows.ts";
import { createLogger, redact } from "../src/log.ts";
import { loadSettings } from "../src/config.ts";
import { TEST_IDENTITY } from "./helpers.ts";

describe("logs never hold a secret", () => {
  it("the setup code, the accessory id and key-shaped text are hidden, whatever their source", () => {
    const line = `pin ${TEST_IDENTITY.setupCode} (${TEST_IDENTITY.setupCode.replace(/-/g, "")}) id ${TEST_IDENTITY.accessoryId} file AccessoryInfo.1A2B3C4D5E6F.json key ${"ab".repeat(32)} X-HM://0023ISYWYABCD`;
    const out = redact(line);
    for (const s of [TEST_IDENTITY.setupCode, "49371205", TEST_IDENTITY.accessoryId, "1A2B3C4D5E6F", "ab".repeat(32), "X-HM://0023ISYWYABCD"]) expect(out).not.toContain(s);
    // An ordinary line is left alone.
    expect(redact("HomeKit port 51826 is open; pid 4242; 2026-11-27T17:20:00.000Z")).toBe("HomeKit port 51826 is open; pid 4242; 2026-11-27T17:20:00.000Z");
  });

  it("the logger redacts every line, including the library's own message that prints the id", () => {
    const lines: string[] = [];
    const logger = createLogger({ sink: (l) => lines.push(l), secrets: () => [TEST_IDENTITY.setupCode] });
    logger.warn(`[${TEST_IDENTITY.accessoryId}] Error while sending event notification`);
    logger.info(`code is ${TEST_IDENTITY.setupCode}`);
    expect(lines.join("\n")).not.toContain(TEST_IDENTITY.accessoryId);
    expect(lines.join("\n")).not.toContain(TEST_IDENTITY.setupCode);
  });
});

describe("the table", () => {
  it("is exactly the owner's list: one switch (AI Mode), the level (Lively, 2026-11-28) and three statuses (Hologram, Camera, Microphone), ids unchanged", () => {
    expect(ROWS.map((r) => [r.id, r.name, r.kind, r.source])).toEqual([
      ["ai-mode", "AI Mode", "switch", { from: "director", field: "aiMode" }],
      ["lively", "Lively", "level", { from: "director", field: "activity" }],
      ["hologram", "Hologram", "status", { from: "launcher", reading: "hologram" }],
      ["camera", "Camera", "status", { from: "launcher", reading: "camera" }],
      ["microphone", "Microphone", "status", { from: "launcher", reading: "microphone" }],
    ]);
    expect(ROWS.filter((r) => r.kind === "switch")).toHaveLength(1);
    expect(ROWS.filter((r) => r.kind === "status")).toHaveLength(3);
    // Lively is shown as the slider by default (the switch is the fallback, one constant away).
    expect(ROWS.find((r) => r.kind === "level")).toMatchObject({ shownAs: "slider" });
    expect(LIVELY_SHOWN_AS).toBe("slider");
    // A tile cuts a name at about 12 characters.
    for (const r of ROWS) expect(r.name.length, r.name).toBeLessThanOrEqual(12);
    expect(() => checkRows(ROWS)).not.toThrow();
  });

  it("refuses duplicate ids or names, a table without exactly one switch, and a second level", () => {
    const sensor: Row = { id: "x", name: "X", kind: "occupancy", source: { from: "launcher", reading: "camera" } };
    expect(() => checkRows([...ROWS, { ...sensor, id: "camera" }])).toThrow(/id/);
    expect(() => checkRows([...ROWS, { ...sensor, name: "Hologram" }])).toThrow(/called/);
    expect(() => checkRows(ROWS.filter((r) => r.kind !== "switch"))).toThrow(/switch/);
    expect(() => checkRows([...ROWS, { id: "second", name: "Second", kind: "switch", source: { from: "director", field: "aiMode" } }])).toThrow(/exactly one switch/);
    // A level is not the switch: the table still needs AI Mode, and takes at most one level.
    expect(() => checkRows(ROWS.filter((r) => r.kind !== "switch"))).toThrow(/exactly one switch/);
    expect(() => checkRows([...ROWS, { id: "busy", name: "Busy", kind: "level", shownAs: "switch", source: { from: "director", field: "activity" } }])).toThrow(/at most one level/);
    expect(() => checkRows(ROWS.filter((r) => r.kind !== "level"))).not.toThrow();
  });
});

describe("settings", () => {
  it("defaults, and everything besides Home stays on 127.0.0.1", () => {
    const s = loadSettings({});
    expect(s).toMatchObject({ name: "Living Frame", hapPort: 51826, directorUrl: "ws://127.0.0.1:8787", launcherStatusUrl: "http://127.0.0.1:5180/kiosk/status" });
    expect(s.persistDir).toMatch(/homekit\/\.persist$/);
    const t = loadSettings({ HOMEKIT_NAME: "Living Frame Test", HOMEKIT_PORT: "51836", HOMEKIT_DIRECTOR_PORT: "8797", HOMEKIT_LAUNCHER_PORT: "5190", HOMEKIT_PERSIST_DIR: "/tmp/hk" });
    expect(t).toMatchObject({ name: "Living Frame Test", hapPort: 51836, directorUrl: "ws://127.0.0.1:8797", launcherStatusUrl: "http://127.0.0.1:5190/kiosk/status", persistDir: "/tmp/hk" });
    expect(() => loadSettings({ HOMEKIT_PORT: "80" })).toThrow();
    expect(() => loadSettings({ HOMEKIT_PERSIST_DIR: "relative/dir" })).toThrow();
    expect(() => loadSettings({ HOMEKIT_NAME: "<script>" })).toThrow();
  });
});
