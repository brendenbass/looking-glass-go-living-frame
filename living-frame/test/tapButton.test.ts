import { Vector3, type Bone } from "three";
import { describe, expect, it } from "vitest";
import type { CharacterInstance, EntryModule } from "../../character-lab/src/api";
import { createStubCanvas } from "../../character-lab/checks/canvas-stub";
import { makeEntryContext } from "../../character-lab/src/context";
import { SEED, SIM_DT } from "../../character-lab/src/protocol";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { ACTIONS } from "../src/contract";
import { OFFLINE_EXTRA_ACTIONS, isOfflineExtraAction } from "../src/offline";
import { IDLE_LEVEL, pressState } from "../src/scene/tapButton";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

describe("the tap button's setting in the address (weather show, step 2)", () => {
  it("absent: no button, as before", () => {
    expect(defaultConfig().tapButton).toBe(false);
    expect(parse("?offline=1").cfg.tapButton).toBe(false);
  });

  it("offline=1&button=1 asks for it", () => {
    const { cfg, warnings } = parse("?offline=1&button=1");
    expect(warnings).toEqual([]);
    expect(cfg.tapButton).toBe(true);
  });

  it("outside offline mode it is refused with a warning (the live frame never shows it)", () => {
    const { cfg, warnings } = parse("?button=1");
    expect(cfg.tapButton).toBe(false);
    expect(warnings).toEqual(["ignored button=1 (offline mode only)"]);
  });
});

describe("the tap is offline only", () => {
  it("is not one of the contract's actions, so no director or reflex can ask for it", () => {
    for (const a of OFFLINE_EXTRA_ACTIONS) expect((ACTIONS as readonly string[]).includes(a)).toBe(false);
    expect(isOfflineExtraAction("tap")).toBe(true);
    expect(isOfflineExtraAction("paw_wave")).toBe(false);
  });
});

describe("the button under a paw", () => {
  const b = { radius: 0.4, top: 0.16, press: 0.05 };

  it("idle when the paw is away or high", () => {
    for (const [y, d] of [[0, 2], [0.8, 0], [Infinity, Infinity]] as const) {
      const s = pressState(y, d, b);
      expect(s.capTop).toBeCloseTo(b.top, 9);
      expect(s.level).toBeCloseTo(IDLE_LEVEL, 3);
      expect(s.pressed).toBe(0);
    }
  });

  it("brightens as the paw comes onto it and is full when it pushes the cap down", () => {
    const touching = pressState(b.top, 0, b);
    expect(touching.level).toBeGreaterThan(0.6);
    expect(touching.capTop).toBeCloseTo(b.top, 9);
    const full = pressState(b.top - b.press, 0, b);
    expect(full.level).toBeCloseTo(1, 9);
    expect(full.pressed).toBeCloseTo(1, 9);
    expect(full.capTop).toBeCloseTo(b.top - b.press, 9);
    // never pushed further than a full press
    expect(pressState(-1, 0, b).capTop).toBeCloseTo(b.top - b.press, 9);
  });
});

// The cat itself, as the page builds it (a glob keeps the type-checker out of the entry's files).
const emberEntry = import.meta.glob<EntryModule>("../../character-lab/entries/ember/index.ts");

type TapCat = CharacterInstance & {
  playExtra(name: string): boolean;
  tapButton(): { x: number; z: number; radius: number; top: number; press: number; paw: string };
};

describe("ember's tap", () => {
  it("presses the button's centre with its paw, holds, and is back in its sitting place, reporting idle throughout", async () => {
    const mod = await Object.values(emberEntry)[0]!();
    const cat = mod.createCat(makeEntryContext(SEED, createStubCanvas)) as TapCat;
    expect(cat.playExtra("no_such_gesture")).toBe(false);
    let t = 0;
    const run = (seconds: number, each?: () => void) => {
      for (let i = 0, n = Math.round(seconds / SIM_DT); i < n; i++) {
        t += SIM_DT;
        cat.update(t, SIM_DT);
        each?.();
      }
    };
    run(2);
    const button = cat.tapButton();
    const paw = cat.skeleton.bones.find((b: Bone) => b.name === button.paw)!;
    const at = new Vector3();
    const pawAt = () => cat.root.worldToLocal(paw.getWorldPosition(at));
    const sitting = pawAt().clone();
    // the button lies clear of the sitting paw (a paw is about 0.45 cm across from its middle)
    expect(Math.hypot(sitting.x - button.x, sitting.z - button.z)).toBeGreaterThan(button.radius + 0.5);

    expect(cat.playExtra("tap")).toBe(true);
    let lowest = Infinity;
    let pressedFor = 0;
    let nearest = Infinity;
    const actions = new Set<string>();
    run(4.5, () => {
      actions.add(cat.currentAction());
      const p = pawAt();
      const d = Math.hypot(p.x - button.x, p.z - button.z);
      if (d < button.radius) lowest = Math.min(lowest, p.y);
      if (d < 0.05 && p.y < button.top - 0.5 * button.press) pressedFor += SIM_DT;
      nearest = Math.min(nearest, d);
    });
    expect([...actions]).toEqual(["idle"]);
    expect(nearest).toBeLessThan(0.01);
    // pressed for a moment (about half a second), and never through the pushed-down button
    expect(pressedFor).toBeGreaterThan(0.3);
    expect(pressedFor).toBeLessThan(1.0);
    expect(lowest).toBeGreaterThan(button.top - button.press - 0.005);
    // back where it sat
    expect(pawAt().distanceTo(sitting)).toBeLessThan(0.01);
    cat.dispose();
  });
});
