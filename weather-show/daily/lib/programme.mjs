// One run of the daily job in programme mode (MODE "programme" in config.mjs; PLAN-morning-programme.md
// part B): lock, forecast (with sunrise and sunset), the day's values, the assembler's plan, skip if
// the Go already shows the day's programme, assemble, check every clip, copy, swap, log.
// On any failure the Go keeps the show it has, and the next run tries again.

import { join, relative } from "node:path";
import { fetchForecast, dateIn } from "./forecast.mjs";
import { decideShow, CODE_WORDS } from "./mapping.mjs";
import { goOps, matchesRecord } from "./go.mjs";
import { programmeOps, matchesProgramme } from "./programme-go.mjs";
import { assembleArgs, checkProgramme, programmeName, pruneProgrammes, readPlan } from "./assemble.mjs";
import { sunFor, sunEvents, villageFor, unitName } from "./sun.mjs";
import { openLog, readJson, writeJson, takeLock, loopMakersRunning, compactStamp } from "./util.mjs";

class StepError extends Error {
  constructor(step, message) {
    super(message);
    this.step = step;
  }
}

const mb = (bytes) => (bytes === null || bytes === undefined ? "?" : (bytes / 1e6).toFixed(1));
const shellWord = (s) => (/^[A-Za-z0-9_./=,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Filming seconds of each take by hand on 4 Dec (the store's entries); slower under the scheduler (LESSONS.md). */
const FILM_SECONDS = { projector: 126, temps: 328, "temps-sway": 287, rain: 327, countdown: 239 };

/** The day's values for the assembling tool, from the forecast and the mapping's decision. */
export function dayValues(fc, d) {
  return { hi: d.hi, lo: d.lo, wx: d.wx, rain: fc.chance === null ? 0 : Math.max(0, Math.min(100, Math.round(fc.chance))), today: fc.date };
}

/** A clip that carries the day's numbers, read by md5 on the Go's cheap check: the temperatures' smallest clip. */
export function probeFor(clips) {
  const temps = clips.filter((c) => c.view === "temps");
  // else any hologram's clip (a take's, never a scene's: a scene may have two versions)
  const pool = temps.length ? temps : clips.filter((c) => c.view !== "projector" && (c.from === "store" || c.from === "filmed now"));
  return [...pool].sort((a, b) => a.bytes - b.bytes)[0] ?? null;
}

/**
 * options: { dryRun, force, checkGo, echo }
 * deps:    { fetch, assemble, transport, processes, now, stamp, sleep, onResult? }
 * cfg:     defaultConfig() or a test's
 * Resolves the run's record (also written to state/last-run.json for real runs).
 */
export async function runProgramme(options, deps, cfg) {
  const { dryRun = false, force = false, checkGo = false, echo = false } = options;
  const { fetch, assemble, transport, processes, now, stamp, sleep } = deps;
  const t0 = now();
  const log = openLog({ dir: cfg.paths.logs, now, echo });
  const statePath = (f) => join(cfg.paths.state, f);
  const rel = (p) => relative(cfg.root, p);
  const go = goOps(transport, cfg.go);
  const pgo = programmeOps(transport, cfg.go);
  const result = { started: stamp(), mode: dryRun ? "dry run" : "real", kind: "programme", outcome: null, step: "start", message: null, log: rel(log.file) };
  deps.onResult?.(result, { log, statePath });
  let lock = null;
  let assembled = false;
  let fcSeen = null;
  let villageTried = false; // this run armed the village's switches (or tried to)
  const at = (step) => (result.step = step);
  /** Arms the village's switches on the Go for `events`; logs; never throws. */
  const armOn = async (events) => {
    villageTried = true;
    try {
      const a = await pgo.arm({ events, now: now() });
      log(`on the Go: ${a.cancelled.length ? `cancelled ${a.cancelled.join(", ")}; ` : ""}${a.armed.length ? `armed ${a.armed.map((x) => `${x.target} at ${x.calendar}`).join(", ")}` : "nothing still to come today"}${a.noManager ? `; ${a.noManager}` : ""}${a.failed.length ? `; ${a.failed.join("; ")}` : ""}; now: ${a.switched ?? "?"}${a.restart ? ` (${a.restart})` : ""}`);
      return { armed: a.armed, now: a.switched, failed: a.failed, noManager: a.noManager };
    } catch (err) {
      log(`could not arm the village's switches: ${err.message}; the village in media/ stays until the next run`);
      return { error: err.message };
    }
  };
  const finish = (outcome, message) => {
    result.outcome = outcome;
    result.message = message;
    return result;
  };

  log(`==== ${dryRun ? "DRY RUN" : "run"} (programme) started ${result.started} (pid ${process.pid}${force ? ", --force" : ""}) ====`);
  try {
    // 1. Lock: one render at a time on this Mac, and one daily run at a time.
    at("lock");
    const makers = loopMakersRunning(processes());
    if (makers.length) {
      const which = makers.map((p) => `pid ${p.pid}`).join(", ");
      if (!dryRun) return finish("busy", `a loop maker is already running (${which}): one render at a time, so nothing was done`);
      log(`note: a loop maker is running now (${which}); a real run would stop here (busy)`);
    }
    if (!dryRun) {
      lock = takeLock(statePath("lock"), { stamp: result.started });
      if (!lock.ok) return finish("busy", `another daily run holds the lock (pid ${lock.holder?.pid}, since ${lock.holder?.since})`);
    }

    // 2. The forecast (with sunrise and sunset), mapped to the day's values; today.json.
    at("fetch");
    const today = dateIn(cfg.location.timezone, t0);
    const fc = await fetchForecast({ fetch, location: cfg.location, userAgent: cfg.userAgent, today, sleep, tries: cfg.limits.forecastTries, waitMs: cfg.limits.forecastWaitMs, timeoutMs: cfg.limits.forecastTimeoutMs, log, sun: true });
    fcSeen = fc;
    result.forecast = { date: fc.date, hiF: fc.hiF, loF: fc.loF, code: fc.code, words: CODE_WORDS[fc.code] ?? null, chance: fc.chance, sunrise: fc.sunrise, sunset: fc.sunset };
    log(`forecast for ${cfg.location.name} on ${fc.date}: high ${fc.hiF} ${fc.units}, low ${fc.loF} ${fc.units}, WMO code ${fc.code} (${CODE_WORDS[fc.code] ?? "unknown"}), rain chance ${fc.chance ?? "unknown"} %, ${fc.sunrise ? `sunrise ${fc.sunrise.slice(11)}, sunset ${fc.sunset.slice(11)}` : `no sunrise or sunset (${fc.sunNote})`}`);
    at("map");
    const d = decideShow(fc, cfg);
    for (const n of d.notes) log(`mapping: ${n}`);
    if (fc.chance === null) log("mapping: no rain chance in the forecast: the programme takes 0 %");
    writeJson(statePath("today.json"), { fetched: result.started, kind: "programme", location: cfg.location, request: fc.url, forecast: result.forecast, enabled: cfg.enabled, decision: d });
    if (!d.ok) return finish("refused", `${d.reason}; the show on the Go stays as it is`);
    const day = dayValues(fc, d);
    result.day = day;
    result.wanted = d.wanted;
    log(`the day's values: hi ${day.hi}, lo ${day.lo}, ${day.wx}${d.wanted !== d.wx ? ` (the forecast's kind: ${d.wanted})` : ""}, rain ${day.rain} %, ${day.today}`);

    // 3. The assembler's plan: which views, which takes the store has, the day's fingerprint.
    at("plan");
    const planPath = statePath("plan.json");
    const common = { root: cfg.root, assemble: cfg.paths.assemble, day, store: cfg.paths.programmeStore, lock: cfg.paths.renderLock };
    const pc = await assemble({ args: assembleArgs({ ...common, plan: planPath }), cwd: cfg.root, log, timeoutMs: cfg.limits.planMs });
    if (pc !== 0) throw new StepError("plan", `the assembler's dry run stopped with exit code ${pc}`);
    const plan = readPlan(planPath);
    const toFilm = plan.takes.filter((t) => !t.inStore);
    const filmMin = Math.round(toFilm.reduce((a, t) => a + (FILM_SECONDS[t.id] ?? 300), 0) / 60);
    log(`plan: views ${plan.views.map((v) => v.id).join(", ") || "none"}; takes ${plan.takes.map((t) => `${t.id} ${t.inStore ? "from the store" : "to film"}`).join(", ") || "none"}${toFilm.length ? ` (filming about ${filmMin} min by hand, more under the scheduler)` : ""}`);
    for (const n of plan.leftOut ?? []) log(`left out: ${n}`);
    result.leftOut = plan.leftOut ?? [];

    // 4. Skip if the Go already shows it: the same day's values, programme and code as the last push, checked on the Go.
    at("check");
    const record = readJson(statePath("last-pushed.json"));
    const isProgramme = record?.kind === "programme";
    const sameAsRecord = Boolean(isProgramme && same(record.day, day) && record.fingerprint === plan.fingerprint && record.codeHash === plan.codeHash);
    if (isProgramme) log(`last pushed ${record.pushedAt}: the programme of ${record.day?.today} (hi ${record.day?.hi}, lo ${record.day?.lo}, ${record.day?.wx}, rain ${record.day?.rain} %)${record.codeHash !== plan.codeHash ? " (the code has changed since)" : record.fingerprint !== plan.fingerprint ? " (the programme's clips differ)" : ""}${record.restarted === false ? " (its menu restart failed)" : ""}`);
    else if (record) log(`last pushed ${record.pushedAt}: the cat show (hi=${record.hi} lo=${record.lo} wx=${record.wx}); the programme replaces it`);
    else log("last pushed: nothing recorded on this Mac");
    const probeName = record?.probe?.name ?? null;
    const matches = (s) => (isProgramme ? matchesProgramme(s, record) : matchesRecord(s, record));
    // the village by day and night: today's sunrise and sunset, the two switches the Go makes itself
    const sun = sunFor(fc, record, day.today);
    const events = sunEvents(sun, cfg.location.timezone);
    const planVillage = (plan.scenes ?? []).find((s) => s.versions?.day && s.versions?.night) ?? null;
    if (planVillage) log(sun ? `the village: ${villageFor(now(), events)} now; day from sunrise ${sun.sunrise.slice(11)}, night from sunset ${sun.sunset.slice(11)} (${sun.from})` : "the village: no sunrise or sunset today (none in the forecast, none recorded): no switching, the first version plays all day");
    let pushedVillage = null;
    // nothing on the Go to switch unless a push put both versions there
    const arm = async () => (!record?.village && !pushedVillage ? null : armOn(events));
    let state = null;
    const clearLook = Boolean(cfg.clearLook);
    if (!dryRun || checkGo) {
      state = await stateWithRetries(pgo, { probe: probeName, looks: clearLook }, cfg, log, sleep);
      log(`on the Go: ${state.files.length} show files in media/ (${mb(state.files.reduce((a, f) => a + f.bytes, 0))} MB), ${matches(state) ? "what the job last pushed" : "not what the job last pushed"}`);
      if (state.looks?.length) log(`on the Go: a quick look in front of the show (${state.looks.map((f) => f.name).join(", ")})${dryRun ? "; a real run takes it off" : "; it is taken off"}`);
    }
    const onGo = state ? matches(state) : null;
    // on a day with nothing new: the village's switches armed again and the version for now put in
    const ensureVillage = async () => {
      if (dryRun || !record?.village) return;
      const v = await arm();
      if (v) result.village = v;
    };
    if (sameAsRecord && onGo && !force) {
      const look = clearLook && state?.looks?.length > 0;
      const what = `the programme of ${day.today}`;
      if (record.restarted === false) {
        if (dryRun) return finish("dry-run", "the Go has the day's programme but its menu restart is still owed; a real run would restart the menu only");
        at("restart");
        if (look) {
          const c = await go.clearLook();
          result.lookCleared = c.cleared;
          if (!c.restarted) throw new StepError("restart", "the look was taken off but the menu did not restart; the next run tries the restart again");
        } else await go.restart();
        writeJson(statePath("last-pushed.json"), { ...record, restarted: true, restartedAt: stamp() });
        await ensureVillage();
        return finish("restarted", `the Go already had ${what}; the menu restart the last push owed is done${look ? " (the look left in front of it was taken off first)" : ""}`);
      }
      if (look) {
        if (dryRun) return finish("dry-run", `the Go already shows ${what}; a real run would only take off the look left in front of it (one menu restart)`);
        at("look");
        try {
          const c = await go.clearLook();
          result.lookCleared = c.cleared;
          log(`on the Go: ${c.cleared.map((n) => `LOOK-CLEARED ${n}`).join(", ")}; ${c.restarted ? "RESTART-OK" : "the menu restart failed (the look is gone; the next menu restart shows the programme alone)"}`);
          await ensureVillage();
          return finish("unchanged", `the Go already shows ${what}: nothing assembled, nothing copied; the look left in front of it was taken off`);
        } catch (err) {
          log(`could not take the look off: ${err.message}`);
          await ensureVillage();
          return finish("unchanged", `the Go already shows ${what}: nothing assembled, nothing copied; the look in front of it could not be taken off (${err.message})`);
        }
      }
      await ensureVillage();
      return finish("unchanged", `the Go already shows ${what}: nothing assembled, nothing copied`);
    }

    const name = programmeName(cfg.programme.prefix, t0);
    const outDir = join(cfg.paths.renders, name);
    const args = assembleArgs({ ...common, out: outDir, storeMaxGb: cfg.programme.storeMaxGb });
    const command = `node ${args.map(shellWord).join(" ")}`;

    if (dryRun) {
      if (sameAsRecord && !state) log("the last push recorded on this Mac is this day's programme: a real run reads the Go and stops there if it still shows it");
      else if (force) log("--force: a real run assembles and pushes even if the Go already shows the day's programme");
      else log(record ? "the day's programme differs from the last push: a real run assembles and pushes" : "nothing pushed yet: a real run assembles and pushes");
      log("DRY RUN: nothing is filmed and nothing is sent to the Go. A real run would:");
      log(`  1. assemble (${toFilm.length ? `films ${toFilm.map((t) => t.id).join(", ")}, about ${filmMin} min by hand` : "every take from the store, about half a minute"}): ${command}`);
      log(`  2. check every clip in ${rel(outDir)}/ against programme-manifest.json: names 01, 02, … in playing order; ${cfg.clipFormat.width}x${cfg.clipFormat.height} ${cfg.clipFormat.codec}; sidecars {"finished":true,"repeat":N,"wide":${cfg.clipFormat.wide}}; sizes and md5s`);
      log(`  3. check free space on ${cfg.go.host}, then copy the clips and sidecars to ${cfg.go.data}/held/show-next/ under hidden .part names${cfg.speed?.reuseOnGo ? " (files the Go already holds are copied there on the Go)" : ""}, check every md5 on the Go, name the sidecars before the clips`);
      log(`  4. right before the menu restart: empty held/show-prev/, move media's show there (every two-digit name: the cat show or a programme), move the new sidecars then clips into media/,${clearLook ? " delete a quick look (media/00-look*) if one was left," : ""} then ${cfg.go.restart}`);
      if (planVillage && events.length) {
        const vNow = villageFor(now(), events);
        const future = events.filter((e) => e.at > now());
        log(`  5. the village: both versions to ${cfg.go.data}/held/village/day/ and night/, the ${vNow} version in media/; then arm on the Go (as lkg, in ${cfg.go.run}, gone at a restart of the Go): ${future.length ? future.map((e) => `${unitName(e.at, e.target)} (${e.target} at ${e.local} local, ${e.at.toISOString().slice(11, 16)} UTC)`).join(", ") : "nothing still to come today"}`);
      } else if (planVillage) log("  5. the village: both versions to held/village/; no switches armed (no sunrise or sunset)");
      else log("  5. the village: no day and night versions in the plan; nothing to arm");
      log(`  6. record the push in ${rel(statePath("last-pushed.json"))}, the run in ${rel(statePath("last-run.json"))}, and log to ${rel(log.file)}`);
      return finish("dry-run", `would assemble and push the programme of ${day.today} (hi ${day.hi}, lo ${day.lo}, ${day.wx}, rain ${day.rain} %)`);
    }

    // 5. Assemble (the assembler takes the render lock for each take it films), then check every clip.
    at("assemble");
    log(`assemble: ${command}`);
    assembled = true;
    const t = now();
    const code = await assemble({ args, cwd: cfg.root, log, timeoutMs: cfg.limits.assembleMs });
    if (code !== 0) throw new StepError("assemble", `the assembling tool stopped with exit code ${code}${code === 2 ? " (a join was refused)" : code === 124 ? " (it ran over its time and was stopped)" : ""}`);
    log(`assembled in ${Math.round((now() - t) / 1000)} s`);
    at("manifest");
    const checked = await checkProgramme({ dir: outDir, day, format: cfg.clipFormat });
    result.leftOut = checked.leftOut;
    for (const n of checked.leftOut) log(`left out of the day: ${n}`);
    // the village by day and night: both versions for held/village/, the one for now in media/
    let files = checked.files;
    const v = checked.village;
    if (v) {
      const vNow = villageFor(now(), events) ?? v.inRoot;
      const byName = new Map(v.files[vNow].map((f) => [f.rel.slice(`village/${vNow}/`.length), f]));
      files = checked.files.map((f) => (byName.has(f.rel) ? { ...byName.get(f.rel), rel: f.rel } : f)).concat(v.files.day, v.files.night);
      pushedVillage = { id: v.id, names: v.names, inMedia: vNow };
      log(`the village: the ${vNow} version goes into media/ (${v.names.join(", ")}), both into held/village/`);
    }
    const total = files.reduce((a, f) => a + f.bytes, 0);
    log(`checked: ${checked.clips.length} clips (${checked.clips.map((c) => c.name).join(", ")})${v ? " and the village's two versions" : ""}, ${files.length} files, ${mb(total)} MB, a round of ${checked.roundSeconds} s`);

    // 6. Copy into held/show-next/ (free space first; .part names; md5 on the Go; sidecars named before clips).
    at("space");
    const need = total + cfg.limits.freeMarginBytes;
    const prep = await pgo.prepare(need, { village: Boolean(v) });
    log(`free on the Go: ${mb(prep.freeBytes)} MB (needed ${mb(need)} MB)`);
    const reused = new Map();
    if (cfg.speed?.reuseOnGo) {
      at("reuse");
      const tr = now();
      try {
        for (const x of await pgo.reuse(files.map((f) => ({ rel: f.rel, bytes: f.bytes, md5: f.md5 })))) reused.set(x.rel, x.from);
        for (const [r, from] of reused) log(`on the Go: re-used ${r} from ${from}`);
        const bytes = files.filter((f) => reused.has(f.rel)).reduce((a, f) => a + f.bytes, 0);
        log(`re-used on the Go: ${reused.size} of ${files.length} files, ${mb(bytes)} MB, in ${Math.round((now() - tr) / 1000)} s`);
      } catch (err) {
        reused.clear();
        log(`re-use on the Go failed (${err.message}); every file goes over Wi-Fi`);
      }
    }
    at("copy");
    const tc = now();
    const staged = new Map(); // md5 -> a rel already in held/show-next/ (re-used or copied)
    for (const f of files) if (reused.has(f.rel) && !staged.has(f.md5)) staged.set(f.md5, f.rel);
    const dups = [];
    let sent = 0;
    for (const f of files) {
      if (reused.has(f.rel)) continue;
      const from = staged.get(f.md5);
      if (from) {
        dups.push({ from, to: f.rel });
        continue;
      }
      sent += f.bytes;
      const s = now();
      const how = await pgo.copy(f.path, f.rel, { timeoutMs: Math.round((f.bytes / cfg.limits.copyMinBytesPerSecond) * 1000) + 120_000 });
      staged.set(f.md5, f.rel);
      log(`copied ${f.rel}: ${mb(f.bytes)} MB in ${((now() - s) / 1000).toFixed(1)} s${how?.note ? ` (${how.note})` : ""}`);
    }
    if (dups.length) {
      await pgo.dup(dups);
      log(`copied on the Go: ${dups.length} files the same as one already there (${dups.map((x) => x.to).join(", ")})`);
    }
    log(`copy done: ${mb(sent)} MB over Wi-Fi in ${Math.round((now() - tc) / 1000)} s`);
    at("verify");
    await pgo.finish(files.map((f) => ({ rel: f.rel, md5: f.md5 })));
    log(`md5 of all ${files.length} files matched on the Go; named in held/show-next/, the sidecars before the clips`);

    // 7. Swap, right before the menu restart; the show in media/ (either kind) goes to held/show-prev/.
    at("swap");
    const fresh = await stateWithRetries(pgo, { probe: probeName, looks: false }, cfg, log, sleep);
    const prevIsDaily = matches(fresh);
    const sw = await pgo.swap({ files: files.map((f) => ({ rel: f.rel, bytes: f.bytes })), prevIsDaily, stamp: compactStamp(now()), clearLook });
    for (const line of sw.out.split("\n").filter((l) => /^(CLEARED|KEPT|SWAPPED|RESTART|UNDONE|LOOK-CLEAR)/.test(l))) log(`on the Go: ${line}`);
    const lookCleared = sw.out.split("\n").filter((l) => l.startsWith("LOOK-CLEARED ")).map((l) => l.slice(13));
    if (lookCleared.length) result.lookCleared = lookCleared;
    let restarted = sw.restarted;
    if (!restarted) {
      log("the menu restart failed; trying once more in 15 s");
      await sleep(15_000);
      try {
        await go.restart();
        restarted = true;
        log("on the Go: RESTART-OK (second try)");
      } catch (err) {
        log(`second restart failed: ${err.message}`);
      }
    }
    // the day's two village switches, armed on the Go (a failure here leaves the village as pushed)
    const armed = v ? await arm() : null;
    if (armed) result.village = { inMedia: pushedVillage.inMedia, ...armed };
    const probe = probeFor(checked.clips);
    // a village clip in media/ may be either version (the Go switches them): its other size is `alt`
    const altOf = (name) => {
      if (!v || !v.files.day.some((f) => f.rel === `village/day/${name}`)) return null;
      const sizes = [...new Set(["day", "night"].map((x) => v.files[x].find((f) => f.rel === `village/${x}/${name}`).bytes))];
      return sizes;
    };
    writeJson(statePath("last-pushed.json"), {
      kind: "programme",
      pushedAt: stamp(),
      day,
      wanted: d.wanted,
      forecastDate: fc.date,
      // the times the switches used (the forecast's, or the last push's carried over): a day without them falls back to these
      sun: sun ? { sunrise: sun.sunrise, sunset: sun.sunset } : { sunrise: fc.sunrise, sunset: fc.sunset },
      codeHash: checked.codeHash,
      fingerprint: checked.fingerprint,
      render: rel(outDir),
      roundSeconds: checked.roundSeconds,
      views: checked.views.map((x) => x.id),
      leftOut: checked.leftOut,
      files: files
        .filter((f) => !f.rel.includes("/"))
        .map((f) => {
          const alt = altOf(f.rel)?.filter((b) => b !== f.bytes);
          return { name: f.rel, bytes: f.bytes, md5: f.md5, ...(alt?.length ? { alt } : {}) };
        }),
      probe: probe ? { name: probe.name, md5: probe.md5 } : null,
      village: v
        ? {
            id: v.id,
            names: v.names,
            inMedia: pushedVillage.inMedia,
            versions: Object.fromEntries(["day", "night"].map((x) => [x, v.files[x].map((f) => ({ name: f.rel.slice(`village/${x}/`.length), bytes: f.bytes, md5: f.md5 }))])),
            events: events.map((e) => ({ at: e.at.toISOString(), target: e.target, local: e.local })),
            armed: armed?.armed ?? [],
            ...(armed?.error ? { armError: armed.error } : {}),
          }
        : null,
      restarted,
    });
    if (!restarted) throw new StepError("restart", "the new programme is in media/ but the menu did not restart; the next run tries the restart again");
    const villageWords = v ? `; the village by ${pushedVillage.inMedia}${armed?.armed?.length ? `, switches armed: ${armed.armed.map((a) => `${a.target} at ${a.calendar}`).join(", ")}` : armed?.error ? ", its switches could not be armed" : ", nothing to arm today"}` : "";
    return finish("pushed", `the Go now shows the programme of ${day.today} (${checked.clips.length} clips, a round of ${checked.roundSeconds} s${checked.leftOut.length ? `; left out: ${checked.leftOut.join("; ")}` : ""}${villageWords})`);
  } catch (err) {
    if (err.step) at(err.step);
    const keeps = result.step === "restart" ? "" : "; the Go keeps the show it had, and the next run tries again";
    return finish("failed", `${err.message}${keeps}`);
  } finally {
    if (assembled) {
      try {
        const gone = pruneProgrammes(cfg.paths.renders, cfg.programme.prefix, cfg.limits.keepRenders);
        if (gone.length) log(`deleted old programme folders: ${gone.join(", ")}`);
      } catch (err) {
        log(`could not delete old programme folders: ${err.message}`);
      }
    }
    // a day the job could not push: the Go keeps the last programme, and its village still changes
    // at today's sunrise and sunset (the forecast's times, else the last push's)
    if (!dryRun && lock?.ok && !villageTried && (result.outcome === "failed" || result.outcome === "refused")) {
      try {
        const rec = readJson(statePath("last-pushed.json"));
        const sun = rec?.kind === "programme" && rec.village ? sunFor(fcSeen ?? {}, rec, dateIn(cfg.location.timezone, t0)) : null;
        const events = sunEvents(sun, cfg.location.timezone);
        if (events.length) {
          log(`the village of the programme the Go keeps: switches for today (${sun.from})`);
          result.village = await armOn(events);
        }
      } catch (err) {
        log(`could not arm the village's switches: ${err.message}`);
      }
    }
    lock?.release?.();
    result.finished = stamp();
    result.seconds = Math.round((now() - t0) / 1000);
    if (!dryRun) writeJson(statePath("last-run.json"), result);
    log(`==== ${result.outcome} at step ${result.step}: ${result.message} (${result.seconds} s) ====`);
  }
}

async function stateWithRetries(pgo, o, cfg, log, sleep) {
  let last;
  for (let i = 0; i < cfg.limits.goTries; i++) {
    try {
      return await pgo.state(o);
    } catch (err) {
      last = err;
      log(`reading the Go, try ${i + 1} of ${cfg.limits.goTries}: ${err.message}`);
      if (i < cfg.limits.goTries - 1) await sleep(cfg.limits.goWaitMs);
    }
  }
  throw new StepError(undefined, `the Go did not answer (${pgo.describe}): ${last?.message}`);
}
