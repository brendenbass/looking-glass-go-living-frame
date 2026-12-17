// THE table: what the owner sees in the Home app. One accessory ("Living Frame"), one row per
// service. A row, its name in Home, its kind or where its value comes from is a one-line change
// here. Keep `id` fixed once the accessory is paired: Home uses it to tell rows apart. Keep names
// short: a tile cuts a name at about 12 characters.
//
// Kinds, and what the Home app does with each:
//   "switch": an On/Off tile the owner switches (AI Mode; exactly one, the accessory's main control).
//   "level":  the activity level (Lively; at most one), set from Home and kept by the director across
//             restarts. Shown as LIVELY_SHOWN_AS says: "slider", a fan tile whose slider stops at three
//             places (off or 0 % low, 50 % moderate, 100 % high), or "switch", a plain On/Off tile
//             (off moderate, on high), the fallback if the slider sits badly beside the switches.
//   "status": a read-only On/Off tile. Home gives tiles only to things that can be switched, so a
//             status is built as a switch that cannot be switched: a tap changes nothing and the
//             tile snaps back to the truth. Off while the reading is false, unknown or stale.
//   Sensors, kept so going back is a one-line change per row. Home lists them only inside the
//   accessory's settings (no tile), with words Apple fixes for each kind:
//   "occupancy": "Detected" / "Not detected" (can also notify when it changes, if switched on in Home)
//   "contact":   "Open" (active) / "Closed" (not active)
//   "motion":    "Detected" / "Not detected"
//   A sensor also sets its fault flag while its source cannot be read or is stale.
// Every row's name reaches Home as the service's ConfiguredName (iOS shows the type's word, such as
// "Switch", without it).

/** A reading the launcher's status gives (see launcherPoll.ts for exactly how each is decided). */
export type LauncherReading = "hologram" | "camera" | "microphone";

export type RowKind = "switch" | "level" | "status" | "occupancy" | "contact" | "motion";

/** How the activity level is shown in Home (see "level" above). */
export type LevelPresentation = "slider" | "switch";

/** THE one constant for Lively's look: "slider" (the default) or "switch" (the fallback). */
export const LIVELY_SHOWN_AS: LevelPresentation = "slider";

export type Row =
  | { id: string; name: string; kind: "switch"; source: { from: "director"; field: "aiMode" } }
  | { id: string; name: string; kind: "level"; shownAs: LevelPresentation; source: { from: "director"; field: "activity" } }
  | { id: string; name: string; kind: "status" | "occupancy" | "contact" | "motion"; source: { from: "launcher"; reading: LauncherReading } };

export const ROWS: readonly Row[] = [
  // The tile's main control. On: the director may use the paid model (within its daily limits).
  { id: "ai-mode", name: "AI Mode", kind: "switch", source: { from: "director", field: "aiMode" } },
  // How lively the cat is while someone is there: low, moderate (the default) or high.
  { id: "lively", name: "Lively", kind: "level", shownAs: LIVELY_SHOWN_AS, source: { from: "director", field: "activity" } },
  // On: the cat is showing on the Go right now.
  { id: "hologram", name: "Hologram", kind: "status", source: { from: "launcher", reading: "hologram" } },
  // On: picture is arriving from the camera and being read.
  { id: "camera", name: "Camera", kind: "status", source: { from: "launcher", reading: "camera" } },
  // On: sound is arriving and being read.
  { id: "microphone", name: "Microphone", kind: "status", source: { from: "launcher", reading: "microphone" } },
];

/** Checks a table: unique ids and names, exactly one switch, at most one level. Throws with a plain reason. */
export function checkRows(rows: readonly Row[]): void {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const r of rows) {
    if (!/^[a-z0-9-]{1,32}$/.test(r.id)) throw new Error(`row id "${r.id}" must be 1-32 lowercase letters, digits or dashes`);
    if (ids.has(r.id)) throw new Error(`two rows have the id "${r.id}"`);
    if (names.has(r.name)) throw new Error(`two rows are called "${r.name}"`);
    ids.add(r.id);
    names.add(r.name);
  }
  if (rows.filter((r) => r.kind === "switch").length !== 1) throw new Error("the table needs exactly one switch (AI Mode)");
  if (rows.filter((r) => r.kind === "level").length > 1) throw new Error("the table may have at most one level (Lively)");
}
