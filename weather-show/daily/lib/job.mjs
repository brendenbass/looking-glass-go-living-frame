// One run of the daily job (PLAN-weather-show.md, step 5, part B):
// lock, forecast, skip if unchanged, render, check the manifest, copy, swap, log.
// On any failure the Go keeps the show it has, and the next run tries again.

import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fetchForecast, dateIn } from "./forecast.mjs";
import { decideShow, pageFor, CODE_WORDS } from "./mapping.mjs";
import { goOps, matchesRecord } from "./go.mjs";
import { programmeOps, matchesProgramme } from "./programme-go.mjs";
import { renderArgs, renderName, checkManifest, pruneRenders, md5Text } from "./render.mjs";
import { openLog, readJson, writeJson, takeLock, loopMakersRunning, compactStamp } from "./util.mjs";

class StepError extends Error {
  constructor(step, message) {
    super(message);
    this.step = step;
  }
}

const mb = (bytes) => (bytes === null || bytes === undefined ? "?" : (bytes / 1e6).toFixed(1));
const shellWord = (s) => (/^[A-Za-z0-9_./=,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/**
 * options: { dryRun, force, checkGo, echo }
 * deps:    { fetch, render, transport, processes, now, stamp, sleep, onResult? }
 * cfg:     defaultConfig() or a test's
 * Resolves the run's record (also written to state/last-run.json for real runs).
 */
export async function runDaily(options, deps, cfg) {
  const { dryRun = false, force = false, checkGo = false, echo = false } = options;
  const { fetch, render, transport, processes, now, stamp, sleep } = deps;
  const t0 = now();
  const log = openLog({ dir: cfg.paths.logs, now, echo });
  const statePath = (f) => join(cfg.paths.state, f);
  const rel = (p) => relative(cfg.root, p);
  const go = goOps(transport, cfg.go);
  const result = { started: stamp(), mode: dryRun ? "dry run" : "real", outcome: null, step: "start", message: null, log: rel(log.file) };
  deps.onResult?.(result, { log, statePath });
  let lock = null;
  let rendered = false;
  const at = (step) => (result.step = step);
  const finish = (outcome, message) => {
    result.outcome = outcome;
    result.message = message;
    return result;
  };

  log(`==== ${dryRun ? "DRY RUN" : "run"} started ${result.started} (pid ${process.pid}${force ? ", --force" : ""}) ====`);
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

    // 2. The forecast, mapped to the show's settings; today.json.
    at("fetch");
    const today = dateIn(cfg.location.timezone, t0);
    const fc = await fetchForecast({ fetch, location: cfg.location, userAgent: cfg.userAgent, today, sleep, tries: cfg.limits.forecastTries, waitMs: cfg.limits.forecastWaitMs, timeoutMs: cfg.limits.forecastTimeoutMs, log });
    result.forecast = { date: fc.date, hiF: fc.hiF, loF: fc.loF, code: fc.code, words: CODE_WORDS[fc.code] ?? null, chance: fc.chance };
    log(`forecast for ${cfg.location.name} on ${fc.date}: high ${fc.hiF} ${fc.units}, low ${fc.loF} ${fc.units}, WMO code ${fc.code} (${CODE_WORDS[fc.code] ?? "unknown"}), rain chance ${fc.chance ?? "unknown"} %`);
    at("map");
    const d = decideShow(fc, cfg);
    for (const n of d.notes) log(`mapping: ${n}`);
    writeJson(statePath("today.json"), { fetched: result.started, location: cfg.location, request: fc.url, forecast: result.forecast, enabled: cfg.enabled, decision: d });
    if (!d.ok) return finish("refused", `${d.reason}; the show on the Go stays as it is`);
    const want = { hi: d.hi, lo: d.lo, wx: d.wx };
    const page = pageFor(want);
    result.show = want;
    result.wanted = d.wanted;
    log(`the day's show: ${page}${d.wanted !== d.wx ? ` (the forecast's kind: ${d.wanted})` : ""}`);

    // 3. Skip if the Go already shows it: the Mac's record of the last push, checked against the Go.
    at("check");
    const timelineText = readFileSync(cfg.paths.timeline, "utf8");
    const timeline = JSON.parse(timelineText);
    const timelineMd5 = md5Text(timelineText);
    const record = readJson(statePath("last-pushed.json"));
    const sameAsRecord = Boolean(record && record.hi === want.hi && record.lo === want.lo && record.wx === want.wx && record.timelineMd5 === timelineMd5);
    if (record?.kind === "programme") log(`last pushed ${record.pushedAt}: the programme of ${record.day?.today}; the cat show replaces it`);
    else if (record) log(`last pushed ${record.pushedAt}: hi=${record.hi} lo=${record.lo} wx=${record.wx}${record.timelineMd5 !== timelineMd5 ? " (the show's script has changed since)" : ""}${record.restarted === false ? " (its menu restart failed)" : ""}`);
    else log("last pushed: nothing recorded on this Mac");

    let state = null;
    const clearLook = Boolean(cfg.clearLook);
    if (!dryRun || checkGo) {
      state = await goStateWithRetries(go, cfg, log, sleep);
      log(`on the Go: ${state.files.length} show files in media/ (${mb(state.files.reduce((a, f) => a + f.bytes, 0))} MB), ${matchesRecord(state, record) ? "the show last pushed" : "not the show last pushed"}`);
      if (state.looks?.length) log(`on the Go: a quick look in front of the show (${state.looks.map((f) => f.name).join(", ")})${dryRun ? "; a real run takes it off" : "; it is taken off"}`);
    }
    const onGo = state ? matchesRecord(state, record) : null;
    if (sameAsRecord && onGo && !force) {
      const look = clearLook && state?.looks?.length > 0;
      if (record.restarted === false) {
        if (dryRun) return finish("dry-run", "the Go has the day's show but its menu restart is still owed; a real run would restart the menu only");
        at("restart");
        if (look) {
          const c = await go.clearLook();
          result.lookCleared = c.cleared;
          if (!c.restarted) throw new StepError("restart", "the look was taken off but the menu did not restart; the next run tries the restart again");
        } else await go.restart();
        writeJson(statePath("last-pushed.json"), { ...record, restarted: true, restartedAt: stamp() });
        return finish("restarted", `the Go already had the day's show; the menu restart the last push owed is done${look ? " (the look left in front of it was taken off first)" : ""}`);
      }
      if (look) {
        if (dryRun) return finish("dry-run", `the Go already shows ${page}; a real run would only take off the look left in front of it (one menu restart)`);
        at("look");
        try {
          const c = await go.clearLook();
          result.lookCleared = c.cleared;
          log(`on the Go: ${c.cleared.map((n) => `LOOK-CLEARED ${n}`).join(", ")}; ${c.restarted ? "RESTART-OK" : "the menu restart failed (the look is gone; the next menu restart shows the show alone)"}`);
          return finish("unchanged", `the Go already shows ${page}: nothing rendered, nothing copied; the look left in front of it was taken off`);
        } catch (err) {
          log(`could not take the look off: ${err.message}`);
          return finish("unchanged", `the Go already shows ${page}: nothing rendered, nothing copied; the look in front of it could not be taken off (${err.message})`);
        }
      }
      return finish("unchanged", `the Go already shows ${page}: nothing rendered, nothing copied`);
    }

    const name = renderName(t0);
    const outDir = join(cfg.paths.renders, name);
    const speed = cfg.speed ?? {};
    const args = renderArgs({ root: cfg.root, makeLoop: cfg.paths.makeLoop, name, timeline: cfg.paths.timeline, page, out: cfg.paths.renders, speed, store: cfg.paths.store, storeMaxGb: cfg.storeMaxGb });
    const renderCommand = `node ${args.map(shellWord).join(" ")}`;

    if (dryRun) {
      if (sameAsRecord && !state) log("the last push recorded on this Mac has the same numbers: a real run reads the Go and stops there if it still shows them");
      else if (force) log("--force: a real run renders and pushes even if the Go already shows these numbers");
      else log(record ? "the numbers or the script differ from the last push: a real run renders and pushes" : "nothing pushed yet: a real run renders and pushes");
      log("DRY RUN: nothing is rendered and nothing is sent to the Go. A real run would:");
      log(`  1. render (about 7 minutes, one at a time): ${renderCommand}`);
      log(`  2. check ${rel(join(outDir, `${name}-manifest.json`))}: clips ${timeline.clips.map((c) => c.name).join(", ")}; ${cfg.clipFormat.width}x${cfg.clipFormat.height} ${cfg.clipFormat.codec}; sidecars {"finished":true,"repeat":N,"wide":${cfg.clipFormat.wide}}; page ${page}; sizes and md5s`);
      log(`  3. check free space on ${cfg.go.host}, then copy 12 files to ${cfg.go.data}/held/show-next/ under hidden .part names (about 12 minutes at 0.6 MB/s), check every md5 on the Go, name each sidecar before its clip`);
      log(`  4. right before the menu restart: empty held/show-prev/, move media/0[1-6]-* there, move the new sidecars then clips into media/,${clearLook ? " delete a quick look (media/00-look*) if one was left," : ""} then ${cfg.go.restart}`);
      log(`  5. record the push in ${rel(statePath("last-pushed.json"))}, the run in ${rel(statePath("last-run.json"))}, and log to ${rel(log.file)}`);
      return finish("dry-run", `would render and push ${page}`);
    }

    // 4. Render, then check the manifest.
    at("render");
    log(`render: ${renderCommand}`);
    rendered = true;
    const t = now();
    const code = await render({ args, cwd: cfg.root, log, timeoutMs: cfg.limits.renderMs });
    if (code !== 0) throw new StepError("render", `the loop maker stopped with exit code ${code} (its own log: ${rel(join(outDir, `${name}-66v-run.log`))})`);
    log(`render done in ${Math.round((now() - t) / 1000)} s`);
    at("manifest");
    const checked = await checkManifest({ dir: outDir, name, timeline, want, format: cfg.clipFormat });
    const total = checked.clips.reduce((a, c) => a + c.bytes + c.sidecarBytes, 0);
    log(`manifest checked: ${checked.clips.length} clips, ${mb(total)} MB, a round of ${checked.roundSeconds} s`);

    // 5. Copy into held/show-next/ (free space first; .part names; md5 on the Go; sidecar named before its clip).
    at("space");
    const need = total + cfg.limits.freeMarginBytes;
    const prep = await go.prepare(need);
    log(`free on the Go: ${mb(prep.freeBytes)} MB (needed ${mb(need)} MB)`);
    // speed.reuseOnGo: files the Go already holds are copied on the Go; only the rest go over Wi-Fi.
    let reused = new Set();
    if (speed.reuseOnGo) {
      at("reuse");
      const tr = now();
      const files = checked.clips.flatMap((c) => [
        { name: c.name, bytes: c.bytes, md5: c.md5 },
        { name: `${c.name}.json`, bytes: c.sidecarBytes, md5: c.sidecarMd5 },
      ]);
      try {
        const got = await go.reuse(files);
        reused = new Set(got.map((x) => x.name));
        for (const x of got) log(`on the Go: re-used ${x.name} from ${x.from}`);
        const bytes = files.filter((f) => reused.has(f.name)).reduce((a, f) => a + f.bytes, 0);
        log(`re-used on the Go: ${reused.size} of ${files.length} files, ${mb(bytes)} MB, in ${Math.round((now() - tr) / 1000)} s; the other ${files.length - reused.size} go over Wi-Fi`);
      } catch (err) {
        reused = new Set();
        log(`re-use on the Go failed (${err.message}); every file goes over Wi-Fi`);
      }
    }
    at("copy");
    const tc = now();
    let sent = 0;
    for (const c of checked.clips) {
      for (const [path, fileName, bytes] of [
        [c.path, c.name, c.bytes],
        [c.sidecarPath, `${c.name}.json`, c.sidecarBytes],
      ]) {
        if (reused.has(fileName)) continue;
        sent += bytes;
        const s = now();
        const how = await go.copy(path, fileName, { timeoutMs: Math.round((bytes / cfg.limits.copyMinBytesPerSecond) * 1000) + 120_000 });
        const secs = (now() - s) / 1000;
        log(`copied ${fileName}: ${mb(bytes)} MB in ${secs.toFixed(1)} s${how?.note ? ` (${how.note})` : ""}`);
      }
    }
    log(`copy done: ${mb(sent)} MB in ${Math.round((now() - tc) / 1000)} s`);
    at("verify");
    await go.finish(checked.clips.map((c) => ({ name: c.name, md5: c.md5, sidecarMd5: c.sidecarMd5 })));
    log(`md5 of all ${checked.clips.length * 2} files matched on the Go; named in held/show-next/, each sidecar before its clip`);

    // 6. Swap, right before the menu restart; the previous show goes to held/show-prev/.
    at("swap");
    const fresh = await goStateWithRetries(go, cfg, log, sleep);
    let sw;
    if (record?.kind === "programme") {
      // MODE switched back to "cat" while the Go holds a programme (lib/programme.mjs): the cat show
      // replaces all of it (every two-digit name), not only 01 to 06. Without a programme record
      // this branch never runs, and the swap below is the one of 4 Dec.
      const pgo = programmeOps(transport, cfg.go);
      const wide = await pgo.state({ probe: record.probe?.name ?? null });
      log("the last push was a programme: the cat show replaces every two-digit file in media/");
      const files = checked.clips.flatMap((c) => [{ rel: c.name, bytes: c.bytes }, { rel: `${c.name}.json`, bytes: c.sidecarBytes }]);
      sw = await pgo.swap({ files, prevIsDaily: matchesProgramme(wide, record), stamp: compactStamp(now()), clearLook });
    } else {
      const prevIsDaily = matchesRecord(fresh, record);
      sw = await go.swap({ clips: checked.clips.map((c) => ({ name: c.name, bytes: c.bytes, sidecarBytes: c.sidecarBytes })), prevIsDaily, stamp: compactStamp(now()), clearLook });
    }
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
    const probe = checked.clips.find((c) => c.name === cfg.probeClip);
    writeJson(statePath("last-pushed.json"), {
      pushedAt: stamp(),
      hi: want.hi,
      lo: want.lo,
      wx: want.wx,
      wanted: d.wanted,
      forecastDate: fc.date,
      timelineMd5,
      render: rel(outDir),
      files: checked.clips.flatMap((c) => [
        { name: c.name, bytes: c.bytes },
        { name: `${c.name}.json`, bytes: c.sidecarBytes },
      ]),
      probe: probe ? { name: probe.name, md5: probe.md5 } : null,
      restarted,
    });
    if (!restarted) throw new StepError("restart", "the new show is in media/ but the menu did not restart; the next run tries the restart again");
    return finish("pushed", `the Go now shows ${page}`);
  } catch (err) {
    if (err.step) at(err.step);
    const keeps = result.step === "restart" ? "" : "; the Go keeps the show it had, and the next run tries again";
    return finish("failed", `${err.message}${keeps}`);
  } finally {
    if (rendered) {
      try {
        const gone = pruneRenders(cfg.paths.renders, cfg.limits.keepRenders);
        if (gone.length) log(`deleted old renders: ${gone.join(", ")}`);
      } catch (err) {
        log(`could not delete old renders: ${err.message}`);
      }
    }
    lock?.release?.();
    result.finished = stamp();
    result.seconds = Math.round((now() - t0) / 1000);
    if (!dryRun) writeJson(statePath("last-run.json"), result);
    log(`==== ${result.outcome} at step ${result.step}: ${result.message} (${result.seconds} s) ====`);
  }
}

async function goStateWithRetries(go, cfg, log, sleep) {
  let last;
  for (let i = 0; i < cfg.limits.goTries; i++) {
    try {
      return await go.state(cfg.probeClip, { looks: Boolean(cfg.clearLook) });
    } catch (err) {
      last = err;
      log(`reading the Go, try ${i + 1} of ${cfg.limits.goTries}: ${err.message}`);
      if (i < cfg.limits.goTries - 1) await sleep(cfg.limits.goWaitMs);
    }
  }
  throw new StepError(undefined, `the Go did not answer (${go.describe}): ${last?.message}`);
}

/** The process's exit code for a run's outcome. */
export function exitCode(outcome) {
  return ["pushed", "unchanged", "restarted", "dry-run"].includes(outcome) ? 0 : 1;
}
