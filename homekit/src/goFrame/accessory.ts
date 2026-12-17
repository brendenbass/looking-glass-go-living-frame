// "Go Frame": the Looking Glass Go's screen, and its playlist, as a television in Apple Home.
//
// - Published on its own (not bridged), category Television, so iOS shows it as a TV tile.
// - Active is the screen (dpms On = active). Reads answer from the last status read; while the Go
//   cannot be reached (or its screen state is not known) they answer "No Response". A write
//   succeeds only once the Go confirms the screen followed; otherwise "No Response", and the tile is
//   put back to the truth. (Unchanged from the first version.)
// - The inputs are the playlist (PLAN-home-player.md): "Play all" (identifier 1, the tile's first
//   input "Show" renamed, same service), then one input per view, each with its identifier for good
//   (viewIds.ts says how the list follows media/ on a paired tile). DisplayOrder gives Home the order.
// - ActiveIdentifier is the tick: it follows lkg-playing from view to view (a projector clip counts
//   as the view after it). Choosing a view writes lkg-play (`play <first> <from> <to>`: the view
//   plays and is held); choosing Play all writes `all` (the round again, from there). Home has its
//   answer as soon as the player has done it, within about 2.5 s (hap-nodejs answers by itself after
//   9 s; LESSONS.md).
// - The screen and a choice: Play all never lights a dark screen. A view lights it, one second
//   after the choice (the view itself is sent at once), unless Home switches the TV (Active) within
//   a second before or after: a scene or automation writes Active and ActiveIdentifier together, in
//   either order, in one request or two (hap-nodejs starts every write of one request at once, in
//   the request's order: Accessory.js handleSetCharacteristics), and then Active decides.
// - RemoteKey: right and left (and next and previous track) step to the next or previous view;
//   play/pause pauses and resumes; the rest, select included, does nothing.
// - An older player (no lkg-playing): Play all only, choosing it changes nothing, keys do nothing:
//   on and off as before.
//
// hap-nodejs declares its enums as ambient const enums, which this project's type-check refuses
// as values: numbers with a type are used instead (as in ../accessory.ts).

import { Accessory, Characteristic, HapStatusError, Service, uuid } from "hap-nodejs";
import type { Categories, CharacteristicValue, HAPStatus, MDNSAdvertiser, PublishInfo } from "hap-nodejs";
import { HAP_STATUS } from "../accessory.ts";
import type { Identity } from "../identity.ts";
import { silentLogger } from "../log.ts";
import type { Logger } from "../log.ts";
import type { PlayerMonitor, PlayerView } from "./player.ts";
import { ScreenError, screenOn } from "./screen.ts";
import type { ScreenView } from "./screen.ts";
import { MAX_INPUTS, displayOrder, isSpare, planInputs, unknownShown } from "./viewIds.ts";
import type { InputEntry, ViewRegistry } from "./viewIds.ts";
import { PLAY_ALL_ID, PLAY_ALL_NAME, isHomeName } from "./views.ts";
import type { Command } from "./views.ts";

const CATEGORY_TELEVISION = 31 as Categories;
/** The library's own announcer (the default, as on the Mac) or the system's avahi-daemon (Linux, over D-Bus). */
const ADVERTISERS: Readonly<Record<"ciao" | "avahi", MDNSAdvertiser>> = { ciao: "ciao" as MDNSAdvertiser, avahi: "avahi" as MDNSAdvertiser };
/** Home asked for an input that does not exist. */
const INVALID_VALUE = -70410 as HAPStatus;

export const TV_SUBTYPE = "go-frame-tv";
/** Play all keeps the first version's input service ("Show"), so Home keeps its place. */
export const PLAY_ALL_SUBTYPE = "input-show";
/** A view's input service: by its identifier, so the service is the same for good. */
export const viewSubtype = (id: number): string => `input-v${id}`;

/** How long a choice from Home waits for the player (Home's answer comes before hap-nodejs's 3 s warning). */
export const CHOICE_WAIT_MS = 2_500;
/** A remote key is answered at once; the command it sends waits this long in the background. */
export const REMOTE_WAIT_MS = 2_500;
/**
 * A view chosen while the screen is dark lights it this long after the choice, unless Home switches
 * the TV within this long before or after (a scene's Active and ActiveIdentifier, in either order).
 */
export const SAME_BREATH_MS = 1_000;

const KEY = { previousTrack: 3, nextTrack: 2, arrowLeft: 6, arrowRight: 7, select: 8, playPause: 11 } as const;
const KEY_NAMES: Readonly<Record<number, string>> = { 0: "rewind", 1: "fast forward", 2: "next track", 3: "previous track", 4: "up", 5: "down", 6: "left", 7: "right", 8: "select", 9: "back", 10: "exit", 11: "play/pause", 15: "information" };

const SOURCE_APPLICATION = Characteristic.InputSourceType.APPLICATION;

/** Which controller wrote or read: its address on the home network (the phone's own when it is at home, else the hub's). */
type Peer = { remoteAddress?: string } | undefined;
const who = (c: Peer): string => (c?.remoteAddress ? ` (from ${c.remoteAddress.replace(/^::ffff:/, "")})` : "");

/** DisplayOrder's identifiers, from its TLV8 (type 1 entries, little-endian). */
export function decodeOrder(b64: string): number[] {
  const b = Buffer.from(b64, "base64");
  const ids: number[] = [];
  for (let i = 0; i + 1 < b.length; ) {
    const type = b[i]!;
    const len = b[i + 1]!;
    if (type === 1 && len >= 1 && len <= 4 && i + 2 + len <= b.length) ids.push(b.readUIntLE(i + 2, len));
    i += 2 + len;
  }
  return ids;
}

/** What the accessory needs from the screen monitor. */
export interface ScreenControl {
  view(): ScreenView;
  setScreen(on: boolean, from: string): Promise<void>;
}

/** What Home would read now (for the state file, the logs and tests). */
export interface GoFrameValues {
  screen: "on" | "off" | "no response";
  input: number;
}

interface InputService {
  svc: Service;
  key: string;
  /** The name this helper last gave it (a rename from Home is kept until this changes). */
  name: string;
}

export class GoFrameAccessory {
  readonly accessory: Accessory;
  private readonly identity: Identity;
  private readonly screen: ScreenControl;
  private readonly player: PlayerMonitor | null;
  private readonly registry: ViewRegistry | null;
  private readonly logger: Logger;
  private readonly maxInputs: number;
  private readonly now: () => Date;
  private readonly tv: Service;
  private readonly active: Characteristic;
  private readonly activeIdentifier: Characteristic;
  private readonly remoteKey: Characteristic;
  private readonly order: Characteristic;
  private readonly playAll: Service;
  private readonly views = new Map<number, InputService>();
  private entries: InputEntry[] = [];
  /** The last warning about views in places the phone may not show (said once until it changes). */
  private lastUnseen = "";
  private readonly breathMs: number;
  private readonly spares: number | undefined;
  /** When Home last wrote Active (ms since the epoch; 0: never). */
  private lastActiveWrite = 0;
  /** A view chosen in the dark, waiting to light the screen. */
  private lighting: { timer: ReturnType<typeof setTimeout>; name: string } | null = null;

  constructor(opts: {
    name: string;
    identity: Identity;
    screen: ScreenControl;
    player?: PlayerMonitor | null;
    registry?: ViewRegistry | null;
    logger?: Logger;
    firmware?: string;
    maxInputs?: number;
    now?: () => Date;
    /** SAME_BREATH_MS; tests make it shorter. */
    breathMs?: number;
    /** Spare places kept ready (viewIds.ts SPARES). */
    spares?: number;
  }) {
    this.identity = opts.identity;
    this.screen = opts.screen;
    this.player = opts.player ?? null;
    this.registry = opts.registry ?? null;
    this.logger = opts.logger ?? silentLogger;
    this.maxInputs = opts.maxInputs ?? MAX_INPUTS;
    this.now = opts.now ?? (() => new Date());
    this.breathMs = opts.breathMs ?? SAME_BREATH_MS;
    this.spares = opts.spares;
    this.accessory = new Accessory(opts.name, uuid.generate(`go-frame:${opts.identity.accessoryId}`));
    this.accessory
      .getService(Service.AccessoryInformation)!
      .setCharacteristic(Characteristic.Manufacturer, "Living Frame")
      .setCharacteristic(Characteristic.Model, "Go Frame")
      .setCharacteristic(Characteristic.SerialNumber, opts.identity.serial)
      .setCharacteristic(Characteristic.FirmwareRevision, opts.firmware ?? "1.0.0");

    const tv = this.accessory.addService(Service.Television, opts.name, TV_SUBTYPE);
    tv.setPrimaryService(true);
    this.tv = tv;
    const tvName = tv.getCharacteristic(Characteristic.ConfiguredName);
    tvName.updateValue(opts.name);
    tvName.onSet((value) => this.logger.info(`Home renamed the TV "${opts.name}" to "${String(value)}"`));
    tv.getCharacteristic(Characteristic.SleepDiscoveryMode).updateValue(Characteristic.SleepDiscoveryMode.ALWAYS_DISCOVERABLE);

    this.active = tv.getCharacteristic(Characteristic.Active);
    this.active.onGet(() => this.readActive());
    this.active.onSet((value) => this.writeActive(value));

    this.activeIdentifier = tv.getCharacteristic(Characteristic.ActiveIdentifier);
    this.activeIdentifier.updateValue(PLAY_ALL_ID);
    this.activeIdentifier.onGet(() => this.activeIdentifier.value as number);
    this.activeIdentifier.onSet((value, _context, connection) => this.writeInput(value, connection));

    this.remoteKey = tv.getCharacteristic(Characteristic.RemoteKey);
    this.remoteKey.onSet((value) => this.writeKey(value));

    this.order = tv.getCharacteristic(Characteristic.DisplayOrder);
    this.order.onSet((value, _context, connection) => {
      // Home's own order is not kept (the playlist's comes back with the next change), but what Home
      // writes is the list it has: worth a line.
      this.logger.info(`Home wrote the input order: ${decodeOrder(String(value)).join(", ") || "(empty)"}${who(connection)}`);
    });

    // Which controller reads the tile's whole layout, and when (a read after each new configuration
    // number is how a controller learns of added places): one line each time.
    const lib = this.accessory as unknown as { handleAccessories: (connection: Peer, callback: unknown) => void };
    const readLayout = lib.handleAccessories;
    lib.handleAccessories = (connection, callback) => {
      try {
        const ids = [PLAY_ALL_ID, ...[...this.views.keys()].sort((a, b) => a - b)];
        this.logger.info(`a controller read the tile's layout${who(connection)}: configuration ${this.accessory._accessoryInfo?.getConfigVersion() ?? "?"}, inputs ${ids.join(", ")}`);
      } catch {
        // a log line must never stop the read
      }
      readLayout.call(this.accessory, connection, callback);
    };

    this.playAll = this.addInput(PLAY_ALL_SUBTYPE, PLAY_ALL_ID, PLAY_ALL_NAME);
    this.tv.addLinkedService(this.playAll);

    // The views remembered from the last run, in the same set (hidden until the player is read), so
    // a restart does not change the list Home knows.
    this.syncInputs();
    this.apply(this.screen.view());
  }

  /** What the library needs to publish (the setup code goes only to the library, never to a log). */
  publishInfo(hapPort: number, advertiser: "ciao" | "avahi" = "ciao"): PublishInfo {
    return {
      username: this.identity.accessoryId,
      pincode: this.identity.setupCode as `${string}-${string}-${string}`,
      port: hapPort,
      category: CATEGORY_TELEVISION,
      advertiser: ADVERTISERS[advertiser],
      // Keep the name exactly as given (the library would otherwise add four characters).
      addIdentifyingMaterial: false,
    };
  }

  /** One InputSource service, not yet added to the accessory. */
  private addInput(subtype: string, id: number, name: string): Service {
    const svc = new Service.InputSource(name, subtype);
    svc.getCharacteristic(Characteristic.Identifier).updateValue(id);
    const cn = svc.getCharacteristic(Characteristic.ConfiguredName);
    cn.updateValue(name);
    cn.onSet((value, _context, connection) => this.logger.info(`Home renamed the input "${String(cn.value)}" to "${String(value)}" (#${id})${who(connection)}`));
    svc.getCharacteristic(Characteristic.InputSourceType).updateValue(SOURCE_APPLICATION);
    svc.getCharacteristic(Characteristic.IsConfigured).updateValue(Characteristic.IsConfigured.CONFIGURED);
    svc.getCharacteristic(Characteristic.CurrentVisibilityState).updateValue(Characteristic.CurrentVisibilityState.SHOWN);
    this.accessory.addService(svc);
    return svc;
  }

  // ---- the list ----

  /** The player's view changed: the list (if the list or the player changed), then the tick. */
  syncPlayer(_view: PlayerView, what: { list: boolean; kind: boolean; playing: boolean }): void {
    if (what.list || what.kind) this.syncInputs();
    this.applyTick();
  }

  /** Brings the inputs in line with the playlist: new views placed, gone ones hidden, the order set. */
  syncInputs(): void {
    const pv = this.player?.view();
    const doc = this.registry?.doc();
    if (!doc) {
      this.entries = [];
      this.setOrder();
      return;
    }
    const plan = planInputs({ views: pv?.list.views ?? [], playerKnown: pv?.kind === "new", doc, now: this.now(), max: this.maxInputs, spares: this.spares });
    const movedIds = new Map(plan.moved.map((m) => [m.id, m]));
    const added: string[] = [];
    let sparesAdded = 0;
    const shown: string[] = [];
    const hidden: string[] = [];
    const renamed: string[] = [];
    const took: string[] = [];
    for (const e of plan.entries) {
      let s = this.views.get(e.id);
      if (!s) {
        const svc = this.addInput(viewSubtype(e.id), e.id, e.name);
        if (!e.shown) this.visibility(svc, false);
        this.tv.addLinkedService(svc);
        s = { svc, key: e.key, name: e.name };
        this.views.set(e.id, s);
        if (e.shown) added.push(e.name);
        else if (isSpare(e.key)) sparesAdded += 1;
        continue;
      }
      s.key = e.key;
      const m = movedIds.get(e.id);
      if (m) took.push(`"${e.name}" in ${m.why === "spare" ? "a spare place" : m.why === "known place" ? `a place the phone shows, once "${s.name}"` : `the place of the hidden "${s.name}"`} (#${e.id})`);
      if (s.name !== e.name) {
        if (!m) renamed.push(`"${s.name}" to "${e.name}"`);
        s.name = e.name;
        s.svc.getCharacteristic(Characteristic.ConfiguredName).updateValue(e.name);
        s.svc.getCharacteristic(Characteristic.Name).updateValue(e.name);
      }
      if (this.visibility(s.svc, e.shown) && !m) (e.shown ? shown : hidden).push(e.name);
    }
    const keep = new Set(plan.entries.map((e) => e.id));
    const removed: string[] = [];
    for (const [id, s] of this.views) {
      if (keep.has(id)) continue;
      this.tv.removeLinkedService(s.svc);
      this.accessory.removeService(s.svc);
      this.views.delete(id);
      removed.push(`"${s.name}" (#${id})`);
    }
    this.entries = plan.entries;
    this.setOrder();
    this.registry?.update(plan.doc);
    const q = (l: string[]) => l.map((n) => `"${n}"`).join(", ");
    if (took.length) this.logger.info(`Home's list: shown at once ${took.join(", ")}`);
    if (added.length || sparesAdded || removed.length) {
      const parts = [added.length ? `added ${q(added)}` : "", sparesAdded ? `added ${sparesAdded} spare place${sparesAdded > 1 ? "s" : ""} for views to come` : "", removed.length ? `removed ${removed.join(", ")}` : ""];
      this.logger.info(`Home's list: ${parts.filter(Boolean).join("; ")} (a new layout: Home shows it when it reads the tile again)`);
    }
    if (shown.length) this.logger.info(`Home's list: shown again ${q(shown)}`);
    if (hidden.length) this.logger.info(`Home's list: hidden ${q(hidden)}${pv?.kind === "new" ? " (not in media/ now)" : " (no lkg-playing)"}`);
    if (renamed.length) this.logger.info(`Home's list: renamed ${renamed.join(", ")}`);
    if (plan.leftOut.length) this.logger.warn(`Home's list is full (${this.maxInputs} inputs): left out ${plan.leftOut.map((v) => `"${v.name}"`).join(", ")}`);
    // A view in a place the phone has never been seen to show may not be on the owner's screen.
    const unseen = pv?.kind === "new" ? unknownShown(plan) : [];
    const unseenKey = unseen.map((e) => `${e.id}:${e.name}`).join("|");
    if (unseenKey && unseenKey !== this.lastUnseen) this.logger.warn(`Home's list: ${unseen.map((e) => `"${e.name}" (#${e.id})`).join(", ")} ${unseen.length > 1 ? "are" : "is"} in a place the phone has not been seen to show: it may not be on the owner's screen. Set a test view aside to free a place the phone shows.`);
    this.lastUnseen = unseenKey;
  }

  /** Shows or hides an input (both characteristics, so a write from Home to IsConfigured is undone at the next change); true if it was shown or hidden now. */
  private visibility(svc: Service, shown: boolean): boolean {
    const vis = svc.getCharacteristic(Characteristic.CurrentVisibilityState);
    const conf = svc.getCharacteristic(Characteristic.IsConfigured);
    const wantVis = shown ? Characteristic.CurrentVisibilityState.SHOWN : Characteristic.CurrentVisibilityState.HIDDEN;
    const wantConf = shown ? Characteristic.IsConfigured.CONFIGURED : Characteristic.IsConfigured.NOT_CONFIGURED;
    if (conf.value !== wantConf) conf.updateValue(wantConf);
    if (vis.value === wantVis) return false;
    vis.updateValue(wantVis);
    return true;
  }

  private setOrder(): void {
    const value = displayOrder([PLAY_ALL_ID, ...this.entries.map((e) => e.id)]);
    if (this.order.value !== value) this.order.updateValue(value);
  }

  // ---- the tick ----

  /** The identifier the tick should be on now. */
  private tickId(): number {
    if (!this.player || this.player.view().kind !== "new") return PLAY_ALL_ID;
    const cur = this.player.current();
    if (!cur) {
      const now = this.activeIdentifier.value as number;
      return now === PLAY_ALL_ID || this.entries.some((e) => e.id === now && e.shown) ? now : PLAY_ALL_ID;
    }
    return this.entries.find((e) => e.key === cur.key && e.shown)?.id ?? PLAY_ALL_ID;
  }

  /** Moves the tick to what plays now (an event to every controller, only when it changes). */
  applyTick(force = false): void {
    const id = this.tickId();
    if (force) this.activeIdentifier.sendEventNotification(id);
    else if (this.activeIdentifier.value !== id) this.activeIdentifier.updateValue(id);
  }

  // ---- Home's writes ----

  /** Home read Active: the screen's last known state, or "No Response". */
  private readActive(): number {
    const on = screenOn(this.screen.view());
    if (on === null) throw new HapStatusError(HAP_STATUS.communicationFailure);
    return on ? Characteristic.Active.ACTIVE : Characteristic.Active.INACTIVE;
  }

  /** Home switched the TV: succeed only once the Go confirms; otherwise "No Response" and the truth. */
  private async writeActive(value: CharacteristicValue): Promise<void> {
    const on = value === Characteristic.Active.ACTIVE || value === true;
    // Active decides the screen: a view chosen in the same breath does not light it after all.
    this.lastActiveWrite = Date.now();
    if (this.lighting) {
      clearTimeout(this.lighting.timer);
      this.logger.info(`"${this.lighting.name}" was chosen with the TV switched ${on ? "on" : "off"} in the same breath: the screen follows the switch`);
      this.lighting = null;
    }
    try {
      await this.screen.setScreen(on, "Home");
    } catch (err) {
      // After the library is done with this write: put the tile back to what is true.
      setImmediate(() => this.apply(this.screen.view()));
      if (!(err instanceof ScreenError)) this.logger.error(`unexpected error while switching the screen: ${err instanceof Error ? err.message : String(err)}`);
      throw new HapStatusError(HAP_STATUS.communicationFailure);
    }
  }

  /** Home chose an input: Play all or a view in the list now; anything else is refused. */
  private async writeInput(value: CharacteristicValue, connection?: Peer): Promise<void> {
    const id = typeof value === "number" ? value : Number(value);
    // A controller that writes a place's identifier has it in its list: the phone showed it (when
    // the choice, or the scene that sends it, was made). Marked once, for good.
    const place = this.entries.find((e) => e.id === id);
    if (place && this.registry?.markChosen(id)) this.logger.info(`place #${id} ("${place.name}") was chosen in Home${who(connection)}: the phone shows it`);
    const refuse = (why: string) => {
      this.logger.info(`Home asked for input ${Number.isFinite(id) ? id : "?"}: ${why}; refused`);
      setImmediate(() => this.applyTick(true));
      return new HapStatusError(INVALID_VALUE);
    };
    const known = this.player?.view().kind === "new";
    if (id === PLAY_ALL_ID) {
      // An older player: nothing to do, as the tile's one input always was.
      if (!known) return;
      return this.choose({ kind: "all" }, PLAY_ALL_NAME);
    }
    const entry = this.entries.find((e) => e.id === id);
    if (!entry || !entry.shown || !known) throw refuse(entry ? "that view is not in the list now" : "no such input");
    const view = this.player!.viewByKey(entry.key);
    if (!view) throw refuse("that view is not in the playlist now");
    return this.choose({ kind: "play", view }, entry.name);
  }

  /** Sends a choice at once (a view may light the screen a moment later). Fails only if the player did not do it. */
  private async choose(c: Command, name: string): Promise<void> {
    const sending = this.player!.command(c, { waitMs: CHOICE_WAIT_MS, from: "Home", name });
    if (c.kind === "play") this.lightLater(name);
    const r = await sending;
    if (r.outcome === "done" || r.outcome === "superseded") return;
    setImmediate(() => this.applyTick(true));
    throw new HapStatusError(HAP_STATUS.communicationFailure);
  }

  /**
   * A view was chosen: if the screen is dark, light it one breath later, unless Home switches the TV
   * meanwhile or did a breath before (then Active decides). Play all never comes here.
   */
  private lightLater(name: string): void {
    if (screenOn(this.screen.view()) !== false) return;
    if (Date.now() - this.lastActiveWrite <= this.breathMs) {
      this.logger.info(`"${name}" was chosen with the TV switched in the same breath: the screen follows the switch`);
      return;
    }
    if (this.lighting) clearTimeout(this.lighting.timer);
    const timer = setTimeout(() => {
      this.lighting = null;
      if (screenOn(this.screen.view()) !== false) return;
      this.screen.setScreen(true, `Home ("${name}" chosen)`).catch(() => {});
    }, this.breathMs);
    timer.unref?.();
    this.lighting = { timer, name };
  }

  /** A key of the remote in Control Center: answered at once; the command goes on in the background. */
  private writeKey(value: CharacteristicValue): void {
    const key = typeof value === "number" ? value : Number(value);
    if (!this.player || this.player.view().kind !== "new") return; // as before: keys do nothing
    if (key === KEY.arrowRight || key === KEY.nextTrack || key === KEY.arrowLeft || key === KEY.previousTrack) {
      const target = this.player.step(key === KEY.arrowRight || key === KEY.nextTrack ? 1 : -1);
      if (!target) return;
      const entry = this.entries.find((e) => e.key === target.key && e.shown);
      if (screenOn(this.screen.view()) === false) void this.screen.setScreen(true, `the remote (${KEY_NAMES[key]})`).catch(() => {});
      void this.player.command({ kind: "play", view: target }, { waitMs: REMOTE_WAIT_MS, from: `the remote (${KEY_NAMES[key]})`, name: entry?.name }).then((r) => {
        if (r.outcome !== "done" && r.outcome !== "superseded") this.applyTick(true);
      });
      this.applyTick();
      return;
    }
    if (key === KEY.playPause) {
      const c: Command = this.player.paused() ? { kind: "resume" } : { kind: "pause" };
      void this.player.command(c, { waitMs: REMOTE_WAIT_MS, from: "the remote (play/pause)" });
      return;
    }
    // select and the rest: nothing.
  }

  /** The screen's view changed: push Active to every controller (nothing while it is not known). */
  apply(view: ScreenView): void {
    const on = screenOn(view);
    if (on === null) return;
    this.active.updateValue(on ? Characteristic.Active.ACTIVE : Characteristic.Active.INACTIVE);
  }

  values(): GoFrameValues {
    const on = screenOn(this.screen.view());
    return { screen: on === null ? "no response" : on ? "on" : "off", input: this.activeIdentifier.value as number };
  }

  /** The inputs now, Play all first, in Home's order (for the state file, the logs and tests). */
  inputList(): { id: number; name: string; shown: boolean; key: string | null }[] {
    return [{ id: PLAY_ALL_ID, name: PLAY_ALL_NAME, shown: true, key: null }, ...this.entries.map((e) => ({ id: e.id, name: e.name, shown: e.shown, key: e.key }))];
  }

  /** The characteristics and services, for tests that read and write them the way a controller would. */
  get parts(): { tv: Service; active: Characteristic; activeIdentifier: Characteristic; remoteKey: Characteristic; displayOrder: Characteristic; playAll: Service; inputs: Service[] } {
    return {
      tv: this.tv,
      active: this.active,
      activeIdentifier: this.activeIdentifier,
      remoteKey: this.remoteKey,
      displayOrder: this.order,
      playAll: this.playAll,
      inputs: [this.playAll, ...[...this.views.values()].map((s) => s.svc)],
    };
  }

  /** Whether any controller (an iPhone's Home) is paired with this accessory. */
  paired(): boolean {
    return this.accessory._accessoryInfo?.paired() ?? false;
  }
}

/** Every input name this accessory gives is one Home shows as written (views.ts homeName). */
export function checkInputNames(names: readonly string[]): void {
  const seen = new Set<string>();
  for (const n of names) {
    if (!isHomeName(n)) throw new Error(`input name "${n}" is not one Home can show`);
    const k = n.toLocaleLowerCase("en");
    if (seen.has(k)) throw new Error(`input name "${n}" is used twice`);
    seen.add(k);
  }
}
