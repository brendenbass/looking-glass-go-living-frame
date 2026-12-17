// The service's own state file (pairing folder / state.json), read by `./frame homekit`.
// It holds nothing secret: no setup code, no accessory id, no keys.

import path from "node:path";
import type { AccessoryValues } from "./accessory.ts";
import type { DirectorView } from "./directorLink.ts";
import { STATE_FILE, writePrivate } from "./identity.ts";
import type { SensorReadings } from "./launcherPoll.ts";

export interface ServiceState {
  v: 1;
  pid: number;
  name: string;
  hapPort: number;
  startedAt: number;
  updatedAt: number;
  running: boolean;
  published: boolean;
  advertised: boolean;
  paired: boolean;
  /** `activity`: the level Lively shows from (null: not reported, or not connected). */
  director: { connected: boolean; aiMode: boolean; aiAvailable: boolean; activity: string | null };
  statuses: { ok: boolean; why: string };
  values: AccessoryValues;
}

export function buildState(input: {
  name: string;
  hapPort: number;
  startedAt: number;
  running: boolean;
  published: boolean;
  advertised: boolean;
  paired: boolean;
  director: DirectorView;
  readings: SensorReadings;
  values: AccessoryValues;
}): ServiceState {
  return {
    v: 1,
    pid: process.pid,
    name: input.name,
    hapPort: input.hapPort,
    startedAt: input.startedAt,
    updatedAt: Date.now(),
    running: input.running,
    published: input.published,
    advertised: input.advertised,
    paired: input.paired,
    director: { connected: input.director.connected, aiMode: input.director.aiMode, aiAvailable: input.director.aiAvailable, activity: input.director.activity ?? null },
    statuses: { ok: input.readings.ok, why: input.readings.why },
    values: input.values,
  };
}

export function writeState(dir: string, state: ServiceState): void {
  writePrivate(path.join(dir, STATE_FILE), JSON.stringify(state, null, 2) + "\n");
}
