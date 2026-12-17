// The one HomeKit accessory, built from the table in rows.ts.
//
// - AI Mode (Switch.On): read from the director's status. While the director link is down, a
//   read or a write answers HomeKit's "no response" error (SERVICE_COMMUNICATION_FAILURE). A write
//   succeeds only after the director's status confirms it; otherwise it fails and Home puts the
//   switch back.
// - Lively (the activity level), shown as a fan (On + RotationSpeed, a slider with three places:
//   off or 0 % low, 50 % moderate, 100 % high) or as a plain switch (off moderate, on high), as
//   rows.ts says. Read from the director's status; a write goes to the director and succeeds only
//   once its status confirms it, like AI Mode, and the tile is then put to the confirmed level (an
//   odd percentage snaps to the nearest place). Director link down, or a director that does not
//   report the level: reads show moderate (down: "no response") and writes answer "no response".
// - Statuses (Switch.On, read-only in effect): on only while the launcher's readings are good and
//   that reading is true. A write from Home changes nothing: it succeeds, and the true value is
//   pushed back shortly after, so the tile snaps back. No "No Response" here: off already means
//   "not running, or not known".
// - Sensors (kept for going back): not detected, with the fault flag, whenever the launcher's
//   readings are not good.
// - Every row's service carries ConfiguredName set to the row's name, so iOS shows that name.
//
// hap-nodejs declares its enums as ambient const enums, which this project's type-check refuses
// as values: numbers with a type and string event names are used instead.

import { Accessory, Characteristic, HapStatusError, Service, uuid } from "hap-nodejs";
import type { Categories, CharacteristicValue, HAPStatus, MDNSAdvertiser, PublishInfo } from "hap-nodejs";
import type { ActivityLevel } from "../../shared/protocol.ts";
import { TIMING } from "./config.ts";
import type { DirectorView } from "./directorLink.ts";
import { LinkError } from "./directorLink.ts";
import type { Identity } from "./identity.ts";
import type { SensorReadings } from "./launcherPoll.ts";
import { describeError, silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";
import { checkRows } from "./rows.ts";
import type { Row } from "./rows.ts";

/** HAPStatus values used here (the library's enum is a const enum). */
export const HAP_STATUS = {
  /** Home shows "No Response". */
  communicationFailure: -70402 as HAPStatus,
  /** The request is not possible right now (AI mode cannot be switched here). */
  notAllowed: -70412 as HAPStatus,
} as const;

const CATEGORY_SWITCH = 8 as Categories;
const ADVERTISER_CIAO = "ciao" as MDNSAdvertiser;

/** What the accessory needs from the director link. */
export interface AiControl {
  view(): DirectorView;
  setAiMode(on: boolean): Promise<void>;
  setActivity(level: ActivityLevel): Promise<void>;
}

/** Lively's slider places: off or 0 % is low, 50 % moderate, 100 % high. */
export const LEVEL_SPEED: Readonly<Record<ActivityLevel, number>> = { low: 0, moderate: 50, high: 100 };

/** The nearest of the three places to a percentage (halfway goes up: 25 % is moderate, 75 % high). */
export function levelFromSpeed(percent: number): ActivityLevel {
  if (!Number.isFinite(percent) || percent < 25) return "low";
  return percent < 75 ? "moderate" : "high";
}

type LauncherRow = Extract<Row, { source: { from: "launcher" } }>;
type LevelRow = Extract<Row, { kind: "level" }>;

/** The Lively row: its On, and the slider's speed (null when shown as a switch). */
interface LevelParts {
  row: LevelRow;
  on: Characteristic;
  speed: Characteristic | null;
}
type SensorKind = "occupancy" | "contact" | "motion";

/** A status row: a switch Home cannot change. */
interface StatusParts {
  row: LauncherRow;
  kind: "status";
  on: Characteristic;
  snapBack: ReturnType<typeof setTimeout> | null;
}

/** A sensor row: its state and its fault flag. */
interface SensorParts {
  row: LauncherRow;
  kind: SensorKind;
  detected: Characteristic;
  fault: Characteristic;
}

type LauncherParts = StatusParts | SensorParts;

/** The value each sensor kind shows for "active" and "not active". */
function sensorValue(kind: SensorKind, active: boolean): number {
  switch (kind) {
    case "occupancy":
      return active ? Characteristic.OccupancyDetected.OCCUPANCY_DETECTED : Characteristic.OccupancyDetected.OCCUPANCY_NOT_DETECTED;
    case "contact":
      // "Open" reads as active, "Closed" as not.
      return active ? Characteristic.ContactSensorState.CONTACT_NOT_DETECTED : Characteristic.ContactSensorState.CONTACT_DETECTED;
    case "motion":
      return active ? 1 : 0;
  }
}

export interface AccessoryValues {
  aiMode: boolean | "no response";
  /** Lively, when the table has it: the director's level, "not reported" by an older director. */
  activity?: ActivityLevel | "not reported" | "no response";
  /** One entry per status or sensor row (the launcher reads this shape from the state file). */
  sensors: Record<string, { name: string; active: boolean; fault: boolean }>;
}

export class FrameAccessory {
  readonly accessory: Accessory;
  private readonly identity: Identity;
  private readonly ai: AiControl;
  private readonly logger: Logger;
  private readonly onChar: Characteristic;
  private readonly level: LevelParts | null = null;
  private readonly launcherRows: LauncherParts[] = [];
  private readonly names = new Map<string, Characteristic>();
  private readings: SensorReadings;

  constructor(opts: { name: string; identity: Identity; rows: readonly Row[]; ai: AiControl; readings: SensorReadings; logger?: Logger; firmware?: string }) {
    checkRows(opts.rows);
    this.identity = opts.identity;
    this.ai = opts.ai;
    this.logger = opts.logger ?? silentLogger;
    this.readings = opts.readings;
    this.accessory = new Accessory(opts.name, uuid.generate(`living-frame:${opts.identity.accessoryId}`));
    this.accessory
      .getService(Service.AccessoryInformation)!
      .setCharacteristic(Characteristic.Manufacturer, "Living Frame")
      .setCharacteristic(Characteristic.Model, "Living Frame")
      .setCharacteristic(Characteristic.SerialNumber, opts.identity.serial)
      .setCharacteristic(Characteristic.FirmwareRevision, opts.firmware ?? "1.0.0");

    let onChar: Characteristic | null = null;
    for (const row of opts.rows) {
      if (row.kind === "switch") {
        const svc = this.accessory.addService(Service.Switch, row.name, row.id);
        svc.setPrimaryService(true);
        this.showName(svc, row);
        onChar = svc.getCharacteristic(Characteristic.On);
        onChar.onGet(() => this.readAi());
        onChar.onSet((value) => this.writeAi(value));
        continue;
      }
      if (row.kind === "level") {
        const slider = row.shownAs === "slider";
        const svc = this.accessory.addService(slider ? Service.Fan : Service.Switch, row.name, row.id);
        this.showName(svc, row);
        const parts: LevelParts = { row, on: svc.getCharacteristic(Characteristic.On), speed: null };
        parts.on.onGet(() => this.levelOn(this.readLevel()));
        parts.on.onSet((value) => this.writeLevelOn(value));
        if (slider) {
          // Three places on the slider: 0, 50 and 100.
          const speed = svc.getCharacteristic(Characteristic.RotationSpeed).setProps({ minValue: 0, maxValue: 100, minStep: 50 });
          speed.onGet(() => LEVEL_SPEED[this.readLevel()]);
          speed.onSet((value) => this.writeLevelSpeed(value));
          parts.speed = speed;
        }
        this.level = parts;
        continue;
      }
      if (row.kind === "status") {
        const svc = this.accessory.addService(Service.Switch, row.name, row.id);
        this.showName(svc, row);
        const parts: StatusParts = { row, kind: "status", on: svc.getCharacteristic(Characteristic.On), snapBack: null };
        parts.on.onGet(() => this.readingOn(row));
        parts.on.onSet(() => this.writeStatus(parts));
        this.launcherRows.push(parts);
        continue;
      }
      const svc =
        row.kind === "occupancy"
          ? this.accessory.addService(Service.OccupancySensor, row.name, row.id)
          : row.kind === "contact"
            ? this.accessory.addService(Service.ContactSensor, row.name, row.id)
            : this.accessory.addService(Service.MotionSensor, row.name, row.id);
      this.showName(svc, row);
      const detected =
        row.kind === "occupancy"
          ? svc.getCharacteristic(Characteristic.OccupancyDetected)
          : row.kind === "contact"
            ? svc.getCharacteristic(Characteristic.ContactSensorState)
            : svc.getCharacteristic(Characteristic.MotionDetected);
      const fault = svc.getCharacteristic(Characteristic.StatusFault);
      const parts: SensorParts = { row, kind: row.kind, detected, fault };
      detected.onGet(() => sensorValue(parts.kind, this.readingOn(row)));
      fault.onGet(() => this.faultValue());
      this.launcherRows.push(parts);
    }
    if (!onChar) throw new Error("the table has no switch");
    this.onChar = onChar;
    // Start from the truth, before anyone reads.
    this.applySensors(opts.readings);
    const v = this.ai.view();
    if (v.connected) this.onChar.updateValue(v.aiMode);
    this.pushLevel(v);
  }

  /**
   * iOS shows a service's own name only from its ConfiguredName characteristic (otherwise the
   * type's word, such as "Switch"). It is optional, so it is declared before it is added.
   */
  private showName(svc: Service, row: Row): void {
    svc.addOptionalCharacteristic(Characteristic.ConfiguredName);
    const c = svc.getCharacteristic(Characteristic.ConfiguredName);
    c.updateValue(row.name);
    // Home may write a name of its own (a rename in the Home app): accepted, kept until the next start.
    c.onSet((value) => this.logger.info(`Home renamed "${row.name}" to "${String(value)}"`));
    this.names.set(row.id, c);
  }

  /** What the library needs to publish (the setup code goes only to the library, never to a log). */
  publishInfo(hapPort: number): PublishInfo {
    return {
      username: this.identity.accessoryId,
      pincode: this.identity.setupCode as `${string}-${string}-${string}`,
      port: hapPort,
      category: CATEGORY_SWITCH,
      advertiser: ADVERTISER_CIAO,
      // Keep the name exactly as given (the library would otherwise add four characters).
      addIdentifyingMaterial: false,
    };
  }

  /** Home read the switch. */
  private readAi(): boolean {
    const v = this.ai.view();
    if (!v.connected) throw new HapStatusError(HAP_STATUS.communicationFailure);
    return v.aiMode;
  }

  /** Home wrote the switch: succeed only once the director's status shows the new setting. */
  private async writeAi(value: CharacteristicValue): Promise<void> {
    const want = value === true || value === 1;
    const before = this.ai.view();
    if (!before.connected) throw new HapStatusError(HAP_STATUS.communicationFailure);
    try {
      await this.ai.setAiMode(want);
      this.logger.info(`AI Mode switched ${want ? "on" : "off"} from Home (confirmed by the director)`);
    } catch (err) {
      const reason = err instanceof LinkError ? err.reason : "down";
      this.logger.warn(`AI Mode ${want ? "on" : "off"} from Home failed (${reason}): ${err instanceof Error ? err.message : describeError(err)}`);
      // Put the switch back to what is true, for every controller.
      const now = this.ai.view();
      if (now.connected) setImmediate(() => this.onChar.updateValue(now.aiMode));
      throw new HapStatusError(reason === "refused" ? HAP_STATUS.notAllowed : HAP_STATUS.communicationFailure);
    }
  }

  /** The level Lively shows: the director's; moderate while it does not report one. Link down: "no response". */
  private readLevel(): ActivityLevel {
    const v = this.ai.view();
    if (!v.connected) throw new HapStatusError(HAP_STATUS.communicationFailure);
    return v.activity ?? "moderate";
  }

  /** Lively's On for a level: the slider is off only at low; the switch is on only at high. */
  private levelOn(level: ActivityLevel): boolean {
    return this.level?.row.shownAs === "switch" ? level === "high" : level !== "low";
  }

  /** The level the tile shows now, without throwing (moderate while not known). */
  private shownLevel(): ActivityLevel {
    return this.ai.view().activity ?? "moderate";
  }

  /**
   * Home wrote Lively's On. Slider: off is low; on from low is moderate (a speed written with it
   * follows and wins); on while already on changes nothing. Switch: on is high; off is moderate
   * (and leaves low as it is: it already reads off).
   */
  private async writeLevelOn(value: CharacteristicValue): Promise<void> {
    const on = value === true || value === 1;
    const now = this.shownLevel();
    const target: ActivityLevel =
      this.level?.row.shownAs === "switch" ? (on ? "high" : now === "low" ? "low" : "moderate") : on ? (now === "low" ? "moderate" : now) : "low";
    await this.writeLevel(target, on ? "switched on" : "switched off");
  }

  /** Home wrote Lively's slider: the nearest of the three places (the tile is then put on it). */
  private async writeLevelSpeed(value: CharacteristicValue): Promise<void> {
    const percent = typeof value === "number" ? value : Number(value);
    await this.writeLevel(levelFromSpeed(percent), `slider at ${Number.isFinite(percent) ? Math.round(percent) : "?"} %`);
  }

  /** Sets the level through the director; succeeds only once its status confirms it. */
  private async writeLevel(target: ActivityLevel, what: string): Promise<void> {
    const before = this.ai.view();
    if (!before.connected) throw new HapStatusError(HAP_STATUS.communicationFailure);
    try {
      await this.ai.setActivity(target);
      this.logger.info(`Lively set to ${target} from Home (${what}; confirmed by the director)`);
    } catch (err) {
      const reason = err instanceof LinkError ? err.reason : "down";
      this.logger.warn(`Lively ${target} from Home (${what}) failed (${reason}): ${err instanceof Error ? err.message : describeError(err)}`);
      throw new HapStatusError(reason === "refused" ? HAP_STATUS.notAllowed : HAP_STATUS.communicationFailure);
    } finally {
      // After the library has stored the written value: put the tile on the level that is true
      // (the confirmed one; an odd percentage snaps to its place), for every controller.
      setImmediate(() => this.pushLevel(this.ai.view()));
    }
  }

  /** Pushes Lively's On and slider for the director's level (nothing while the link is down). */
  private pushLevel(view: DirectorView): void {
    if (!this.level || !view.connected) return;
    const level = view.activity ?? "moderate";
    this.level.on.updateValue(this.levelOn(level));
    this.level.speed?.updateValue(LEVEL_SPEED[level]);
  }

  /**
   * Home wrote a status: change nothing. The write succeeds (the library then holds the written
   * value), and a moment later the true value is pushed to every controller, so the tile snaps back.
   */
  private writeStatus(s: StatusParts): void {
    this.logger.info(`Home tried to switch "${s.row.name}"; it is a status and cannot be switched`);
    if (s.snapBack) clearTimeout(s.snapBack);
    s.snapBack = setTimeout(() => {
      s.snapBack = null;
      s.on.updateValue(this.readingOn(s.row));
    }, TIMING.statusSnapBackMs);
    s.snapBack.unref();
  }

  /** The director's view changed: push the switch's value (a down link answers reads with an error). */
  applyDirector(view: DirectorView): void {
    if (view.connected) this.onChar.updateValue(view.aiMode);
    this.pushLevel(view);
  }

  /** The launcher's readings changed: push every status and sensor. */
  applySensors(readings: SensorReadings): void {
    this.readings = readings;
    for (const p of this.launcherRows) {
      if (p.kind === "status") {
        p.on.updateValue(this.readingOn(p.row));
      } else {
        p.detected.updateValue(sensorValue(p.kind, this.readingOn(p.row)));
        p.fault.updateValue(this.faultValue());
      }
    }
  }

  /** A row's reading: true only while the readings are good and that reading is true. */
  private readingOn(row: LauncherRow): boolean {
    return this.readings.ok && this.readings.values[row.source.reading];
  }

  private faultValue(): number {
    return this.readings.ok ? Characteristic.StatusFault.NO_FAULT : Characteristic.StatusFault.GENERAL_FAULT;
  }

  /** The values Home would read right now (for the state file, the logs and tests). */
  values(): AccessoryValues {
    const v = this.ai.view();
    const sensors: AccessoryValues["sensors"] = {};
    for (const p of this.launcherRows) sensors[p.row.id] = { name: p.row.name, active: this.readingOn(p.row), fault: !this.readings.ok };
    const out: AccessoryValues = { aiMode: v.connected ? v.aiMode : "no response", sensors };
    if (this.level) out.activity = !v.connected ? "no response" : (v.activity ?? "not reported");
    return out;
  }

  /** The characteristics, for tests that read and write them the way a controller would. */
  get characteristics(): {
    aiMode: Characteristic;
    statuses: Record<string, Characteristic>;
    sensors: Record<string, { detected: Characteristic; fault: Characteristic }>;
    names: Record<string, Characteristic>;
    lively: { on: Characteristic; speed: Characteristic | null } | null;
  } {
    const statuses: Record<string, Characteristic> = {};
    const sensors: Record<string, { detected: Characteristic; fault: Characteristic }> = {};
    for (const p of this.launcherRows) {
      if (p.kind === "status") statuses[p.row.id] = p.on;
      else sensors[p.row.id] = { detected: p.detected, fault: p.fault };
    }
    return { aiMode: this.onChar, statuses, sensors, names: Object.fromEntries(this.names), lively: this.level ? { on: this.level.on, speed: this.level.speed } : null };
  }

  /** Whether any controller (an iPhone's Home) is paired with this accessory. */
  paired(): boolean {
    return this.accessory._accessoryInfo?.paired() ?? false;
  }
}
