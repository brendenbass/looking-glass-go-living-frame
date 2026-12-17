import type { GestureId, PerceptionStatus, PersonObservation, ViewerState } from "../contract";
import type { SensesSinks } from "./senses";

interface SimPerson {
  obs: PersonObservation;
  present: boolean;
  enteredAt: number;
}

let nextId = 1;

/**
 * A stand-in for the perception library's camera side (?simulate=1): the pointer drives person 1
 * (horizontal position as angleDeg, vertical as elevationDeg, wheel or Z for distance),
 * person 2 stands still off to the left. It produces the same three outputs in the same
 * order as the real library: ViewerState about 12 times a second, person_entered/person_left
 * and gesture events, and a status, which reports "stalled" before the person_left events a
 * stall causes, just as the library does.
 */
export class ViewerSimulator {
  enabled = false;
  stalled = false;
  status: PerceptionStatus = { state: "off", note: "simulation off" };
  readonly state: ViewerState = { ts: 0, people: [], focusId: undefined };
  /** Horizontal range covered by the pointer, degrees either side of centre. */
  readonly angleRange = 45;
  angleDeg = 0;
  elevationDeg = 8;
  distanceM = 1.5;
  private readonly persons: SimPerson[] = [
    { obs: { id: 0, angleDeg: 0, elevationDeg: 8, distanceM: 1.5, facing: true }, present: false, enteredAt: 0 },
    { obs: { id: 0, angleDeg: -25, elevationDeg: 3, distanceM: 2.6, facing: false }, present: false, enteredAt: 0 },
  ];
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly sinks: SensesSinks) {}

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) {
      this.stalled = false;
      this.setStatus({ state: "ok", note: "simulated viewer" });
      this.timer = setInterval(() => this.tick(), 1000 / 12);
    } else {
      if (this.timer !== undefined) clearInterval(this.timer);
      this.timer = undefined;
      this.setStatus({ state: "off", note: "simulation off" });
      for (let i = 0; i < this.persons.length; i++) if (this.persons[i]!.present) this.leave(i);
      this.publish();
    }
  }

  /** Pointer position over the stage, 0..1 from the left and from the top. */
  setPointer(nx: number, ny: number): void {
    this.angleDeg = clamp((nx - 0.5) * 2 * this.angleRange, -this.angleRange, this.angleRange);
    this.elevationDeg = clamp((0.5 - ny) * 50 + 5, -20, 30);
  }

  setDistance(m: number): void {
    this.distanceM = clamp(m, 0.4, 4);
  }

  isPresent(index: number): boolean {
    return this.persons[index]?.present ?? false;
  }

  /** Person `index` (0 follows the pointer, 1 stands still) enters or leaves. */
  togglePerson(index: number): void {
    if (!this.enabled || this.stalled) return;
    if (this.persons[index]!.present) this.leave(index);
    else this.enter(index);
    this.publish();
  }

  /** Freeze the simulated camera: status first, then everyone "leaves", as the library does. */
  setStalled(on: boolean): void {
    if (!this.enabled || on === this.stalled) return;
    this.stalled = on;
    if (on) {
      const was = this.persons.map((p) => p.present);
      this.setStatus({ state: "stalled", note: "simulated: no camera frames for 2 s" });
      for (let i = 0; i < this.persons.length; i++) if (this.persons[i]!.present) this.leave(i);
      this.wasPresent = was;
      this.publish();
    } else {
      this.setStatus({ state: "ok", note: "simulated viewer" });
      // Tracks start afresh after a stall, so the people come back with new ids.
      for (let i = 0; i < this.persons.length; i++) if (this.wasPresent[i]) this.enter(i);
      this.publish();
    }
  }
  private wasPresent: boolean[] = [];

  gesture(gesture: GestureId): void {
    if (!this.enabled || this.stalled) return;
    const p = this.focus();
    if (!p) return;
    this.sinks.onEvent({ type: "gesture", ts: Date.now(), gesture, person: { ...p.obs } });
  }

  /** The person the cat should attend to (person 1 when present). */
  focusObservation(): PersonObservation | undefined {
    return this.focus()?.obs;
  }

  get count(): number {
    return this.persons.filter((p) => p.present).length;
  }

  private focus(): SimPerson | undefined {
    return this.persons[0]!.present ? this.persons[0] : this.persons[1]!.present ? this.persons[1] : undefined;
  }

  private enter(index: number): void {
    const p = this.persons[index]!;
    p.present = true;
    p.obs.id = nextId++;
    p.enteredAt = Date.now();
    this.update();
    this.sinks.onEvent({ type: "person_entered", ts: Date.now(), count: this.count, person: { ...p.obs } });
  }

  private leave(index: number): void {
    const p = this.persons[index]!;
    p.present = false;
    this.sinks.onEvent({ type: "person_left", ts: Date.now(), count: this.count, personId: p.obs.id, visitSeconds: Math.round((Date.now() - p.enteredAt) / 100) / 10 });
  }

  private update(): void {
    const p = this.persons[0]!.obs;
    p.angleDeg = Math.round(this.angleDeg * 10) / 10;
    p.elevationDeg = Math.round(this.elevationDeg * 10) / 10;
    p.distanceM = Math.round(this.distanceM * 100) / 100;
    // Person 2 sways a little, as a real track does.
    const q = this.persons[1]!.obs;
    q.angleDeg = Math.round((-25 + 1.5 * Math.sin(Date.now() / 1700)) * 10) / 10;
  }

  private tick(): void {
    if (!this.enabled || this.stalled) return;
    this.update();
    this.publish();
  }

  private publish(): void {
    const s = this.state;
    s.ts = Date.now();
    s.people.length = 0;
    if (!this.stalled) for (const p of this.persons) if (p.present) s.people.push(p.obs);
    s.focusId = this.focus()?.obs.id;
    if (this.enabled || s.people.length === 0) this.sinks.onViewerState(s);
  }

  /** The simulator stands in for the camera only, so the overall status is the camera side's. */
  private setStatus(status: PerceptionStatus): void {
    this.status = status;
    this.sinks.onStatus(status, status);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
