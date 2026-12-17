import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import { DEFAULT_MODEL_URLS, MEDIAPIPE_VERSION } from "../src/config";
import { DEFAULT_CORE_CONFIG } from "../src/core/config";
import { PerceptionCore } from "../src/core/engine";
import { measureFace } from "../src/core/facing";
import { CANNED_GESTURE_MAP, GestureDebouncer, HAND_GESTURES, handGestureSlot } from "../src/core/gestures";
import { GESTURES } from "../src/protocol";
import { ofType, runScene, swing, T0 } from "./harness";
import { CAM, makeFace, makePose, type PersonSpec } from "./synth";

describe("facing", () => {
  const facingAfter = (spec: PersonSpec) => runScene({ durationMs: 2000, people: () => [spec] }).last.people[0]!.facing;

  it("uses the pose (nose between the ears) when no face result is available", () => {
    expect(facingAfter({ angleDeg: 0, distanceM: 3 })).toBe(true);
    expect(facingAfter({ angleDeg: 25, distanceM: 3 })).toBe(true); // off to the side but looking at the display
    expect(facingAfter({ angleDeg: 0, distanceM: 3, headYawDeg: 45 })).toBe(false);
    expect(facingAfter({ angleDeg: 0, distanceM: 3, headYawDeg: -45 })).toBe(false);
  });

  it("treats a back view as not facing", () => {
    expect(facingAfter({ angleDeg: 0, distanceM: 2.5, bodyYawDeg: 180 })).toBe(false);
  });

  it("measures head turn from face landmarks", () => {
    const m = { turn: 0, pitch: 0, ipdPx: 0, noseX: 0, noseY: 0 };
    measureFace(makeFace({ angleDeg: 0, distanceM: 1 }), CAM.W, CAM.H, m);
    expect(m.turn).toBeLessThan(0.05);
    expect(m.pitch).toBeGreaterThan(0.4);
    expect(m.pitch).toBeLessThan(0.7);
    // 63 mm with a 914 px focal length; the eyes sit 8 cm in front of the head centre at 1 m.
    expect(m.ipdPx).toBeCloseTo((0.063 * 914.1) / 0.92, 0);
    measureFace(makeFace({ angleDeg: 0, distanceM: 1, headYawDeg: 15 }), CAM.W, CAM.H, m);
    expect(m.turn).toBeLessThan(DEFAULT_CORE_CONFIG.facing.enter);
    measureFace(makeFace({ angleDeg: 0, distanceM: 1, headYawDeg: 30 }), CAM.W, CAM.H, m);
    expect(m.turn).toBeGreaterThan(DEFAULT_CORE_CONFIG.facing.exit);
  });

  it("lets fresh face results drive facing, with hysteresis", () => {
    const core = new PerceptionCore({ camera: { horizontalFovDeg: CAM.hfovDeg } });
    // The pose says "looking away" (head turned 50 degrees)...
    const pose = { angleDeg: 10, distanceM: 1.2, headYawDeg: 50 };
    const states: boolean[] = [];
    let yaw = 0;
    for (let i = 0; i < 12 * 6; i++) {
      const ts = T0 + (i * 1000) / 12;
      core.ingestPose({ ts, imageWidth: CAM.W, imageHeight: CAM.H, poses: [makePose(pose)] });
      // ...but the face model, which is better up close, says otherwise. Head yaw over time:
      // 0 deg (facing), then 22 deg (inside the hysteresis band), then 35 deg, then 22 again.
      yaw = i < 24 ? 0 : i < 36 ? 22 : i < 48 ? 35 : 22;
      if (i % 2 === 0) core.ingestFaces({ ts: ts + 1, imageWidth: CAM.W, imageHeight: CAM.H, faces: [makeFace({ ...pose, headYawDeg: yaw })] });
      states.push(core.viewerState.people[0]?.facing ?? false);
    }
    expect(states.slice(6, 24).every(Boolean)).toBe(true); // frontal face wins over the pose cue
    expect(states.slice(26, 36).every(Boolean)).toBe(true); // 22 degrees: stays facing (hysteresis)
    expect(states.slice(42, 48).every((s) => !s)).toBe(true); // 35 degrees: not facing
    expect(states.slice(54, 72).every((s) => !s)).toBe(true); // back to 22: stays not facing
  });

  it("asks for faces only while someone is close", () => {
    const near = runScene({ durationMs: 1500, people: () => [{ angleDeg: 0, distanceM: 1.5 }] });
    expect(near.core.wantsFaces()).toBe(true);
    const far = runScene({ durationMs: 1500, people: () => [{ angleDeg: 0, distanceM: 4 }] });
    expect(far.core.wantsFaces()).toBe(false);
    const nobody = runScene({ durationMs: 1500, people: () => [] });
    expect(nobody.core.wantsFaces()).toBe(false);
    expect(nobody.core.wantsGestures()).toBe(false);
    expect(far.core.wantsGestures()).toBe(true);
  });
});

describe("hand gestures", () => {
  it("maps MediaPipe's canned gestures only onto contract gestures", () => {
    for (const id of Object.values(CANNED_GESTURE_MAP)) expect(GESTURES).toContain(id);
    for (const id of HAND_GESTURES) expect(GESTURES).toContain(id);
    // Every contract gesture is produced by something: the hand model or the wave detector.
    expect(new Set([...HAND_GESTURES, "wave"])).toEqual(new Set(GESTURES));
    expect(handGestureSlot("Closed_Fist")).toBe(-1);
    expect(handGestureSlot("ILoveYou")).toBe(-1);
    expect(handGestureSlot("None")).toBe(-1);
    expect(HAND_GESTURES[handGestureSlot("Thumb_Up")]).toBe("thumbs_up");
    expect(HAND_GESTURES[handGestureSlot("Pointing_Up")]).toBe("point");
  });

  it("fires a held thumbs-up once, for the right person", () => {
    const r = runScene({
      durationMs: 6000,
      people: () => [{ angleDeg: 20, distanceM: 2 }, { angleDeg: -20, distanceM: 2 }],
      gestures: (t) => (t >= 2000 && t < 4500 ? [{ person: 1, name: "Thumb_Up", hand: "right" }] : []),
    });
    const g = ofType(r.events, "gesture");
    expect(g).toHaveLength(1);
    expect(g[0]!.gesture).toBe("thumbs_up");
    const bId = r.last.people.find((p) => p.angleDeg < 0)!.id;
    expect(g[0]!.person.id).toBe(bId);
  });

  it("ignores low scores, a single frame, and unmapped gestures", () => {
    const r = runScene({
      durationMs: 6000,
      people: () => [{ angleDeg: 0, distanceM: 2 }],
      gestures: (t) => {
        if (t >= 1000 && t < 2000) return [{ person: 0, name: "Victory", score: 0.4 }];
        if (t >= 2500 && t < 2600) return [{ person: 0, name: "Victory" }]; // one frame only
        if (t >= 3000 && t < 5000) return [{ person: 0, name: "Closed_Fist" }];
        return [];
      },
    });
    expect(ofType(r.events, "gesture")).toHaveLength(0);
  });

  it("does not attribute a hand that is nowhere near anyone", () => {
    const events: string[] = [];
    const c2 = new PerceptionCore({ camera: { horizontalFovDeg: CAM.hfovDeg } }, { onEvent: (e) => events.push(e.type) });
    for (let i = 0; i < 40; i++) {
      const ts = T0 + i * 100;
      c2.ingestPose({ ts, imageWidth: CAM.W, imageHeight: CAM.H, poses: [makePose({ angleDeg: 25, distanceM: 3 })] });
      c2.ingestGestures({
        ts: ts + 1,
        imageWidth: CAM.W,
        imageHeight: CAM.H,
        hands: [Array.from({ length: 21 }, () => ({ x: 0.9, y: 0.2 }))],
        gestures: [[{ categoryName: "Thumb_Up", score: 0.95 }]],
      });
    }
    expect(events.filter((e) => e === "gesture")).toHaveLength(0);
  });

  it("suppresses open_palm while waving, but reports a still open palm", () => {
    const wave = runScene({
      durationMs: 6000,
      people: (t) => [{ angleDeg: 0, distanceM: 2, right: t >= 1500 && t < 4000 ? { kind: "raised", swingM: swing(t, 1500) } : { kind: "down" } }],
      gestures: (t) => (t >= 1500 && t < 4000 ? [{ person: 0, name: "Open_Palm" }] : []),
      noisePx: 1.5,
    });
    expect(ofType(wave.events, "gesture").map((e) => e.gesture)).toEqual(["wave"]);

    const still = runScene({
      durationMs: 6000,
      people: (t) => [{ angleDeg: 0, distanceM: 2, right: t >= 1500 && t < 4000 ? { kind: "raised", swingM: 0 } : { kind: "down" } }],
      gestures: (t) => (t >= 1500 && t < 4000 ? [{ person: 0, name: "Open_Palm" }] : []),
      noisePx: 1.5,
    });
    expect(ofType(still.events, "gesture").map((e) => e.gesture)).toEqual(["open_palm"]);
  });

  it("re-arms a gesture only after it has been absent", () => {
    const d = new GestureDebouncer(DEFAULT_CORE_CONFIG.gestures);
    const thumb = 1 << HAND_GESTURES.indexOf("thumbs_up");
    let fired = 0;
    // Held for 10 s at 6 Hz: one event.
    for (let i = 0; i < 60; i++) if (d.update(i * 167, thumb)) fired++;
    expect(fired).toBe(1);
    // Absent for 1 s, then shown again after the cooldown: a second event.
    for (let i = 60; i < 66; i++) d.update(i * 167, 0);
    for (let i = 66; i < 80; i++) if (d.update(i * 167, thumb)) fired++;
    expect(fired).toBe(2);
  });
});

describe("packaging", () => {
  it("pins the MediaPipe WASM URL to the installed package version", () => {
    expect(pkg.dependencies["@mediapipe/tasks-vision"]).toBe(MEDIAPIPE_VERSION);
    expect(pkg.dependencies["@mediapipe/tasks-audio"]).toBe(MEDIAPIPE_VERSION);
    expect(DEFAULT_MODEL_URLS.audioWasmBase).toContain(`tasks-audio@${MEDIAPIPE_VERSION}/`);
    expect(DEFAULT_MODEL_URLS.wasmBase).toContain(`tasks-vision@${MEDIAPIPE_VERSION}/`);
  });

  it("emits events that are plain JSON with no undefined fields", () => {
    const r = runScene({ durationMs: 12000, people: (t) => (t < 9000 ? [{ angleDeg: 3, distanceM: 2 }] : []) });
    for (const e of r.events) {
      const json = JSON.parse(JSON.stringify(e));
      expect(json).toEqual(e);
      expect(Object.values(e).every((v) => v !== undefined)).toBe(true);
    }
  });
});
