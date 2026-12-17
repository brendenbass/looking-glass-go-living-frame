#!/usr/bin/env node
/**
 * The one-level fault (LESSONS.md, 4 and 17 Dec 2026): now and then a whole page load draws every
 * picture one level off. This makes it happen on purpose and records what each load saw: one home
 * picture (or any frame) of one case, filmed as hologram-stills.mjs films it, over many page loads.
 *
 *   node weather-show/tools/flake-probe.mjs --out <dir> --runs 5 --loads 4 [--port 5214]
 *     [--script weather-show/programme-temps.json] [--page "hi=68&lo=45&wx=rain"] [--frame 0]
 *     [--plan <plan.json>] [--lock <render lock folder>] [--fresh-vite] [--good <woven md5>] [--wait-ms 300]
 *
 * --plan takes hologram-stills.mjs's plan (cases with script, page and frames): each load is one case,
 * in the plan's order, as the stills and the home check load them; --loads repeats the whole plan.
 *
 * A run is a fresh headless Chrome (a new throwaway profile: cold); within a run each load after the
 * first navigates the same page again (warm). --fresh-vite also starts a new dev server for each run
 * (otherwise one serves all runs). With --lock the render lock is taken for each run and given back
 * between runs (it waits while another render holds it).
 *
 * Out: probe.json (per load: woven and quilt md5, times, the WebGL renderer, what the page and the dev
 * server logged during the load), and for every md5 the first time it is seen: <md5>-woven.png and
 * <md5>-quilt.rgba (4092 x 4092 RGBA, as read), so a good and a bad picture of the same frame can be
 * compared.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";
import { mergePage } from "../../loops/lib/timeline.mjs";
import { FFMPEG } from "../../loops/lib/ffmpeg.mjs";
import { takeDirLock } from "../../tools/lib/guard.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = opt("out");
const RUNS = Number(opt("runs", "3"));
const LOADS = Number(opt("loads", "3"));
const PORT = Number(opt("port", "5214"));
const SCRIPT = opt("script");
const PAGE = opt("page", "");
const FRAME = Number(opt("frame", "0"));
const LOCK = opt("lock");
const GOOD = opt("good");
const WAIT_MS = Number(opt("wait-ms", "300"));
const FRESH_VITE = args.includes("--fresh-vite");
if (!OUT) {
  console.error("usage: node weather-show/tools/flake-probe.mjs --out <dir> [--runs 3] [--loads 3] [--script <programme.json>] [--page <settings>] [--frame 0] [--port 5214] [--lock <dir>] [--fresh-vite] [--good <md5>]");
  process.exit(2);
}
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const md5 = (b) => createHash("md5").update(b).digest("hex");
const PLAN = opt("plan");
const CASES = (PLAN ? JSON.parse(readFileSync(PLAN, "utf8")).cases : [{ name: "case", script: SCRIPT, page: PAGE, frames: [FRAME] }]).map((c) => {
  const sc = c.script ? JSON.parse(readFileSync(join(ROOT, c.script), "utf8")) : null;
  return { name: c.name, s: sc, settings: sc ? mergePage(sc.page, c.page ?? "") : (c.page ?? ""), frames: c.frames };
});
const settings = CASES.length === 1 ? CASES[0].settings : PLAN;

function topFirstRgb(rgba, w, h) {
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4;
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 3] = rgba[src + x * 4];
      out[(y * w + x) * 3 + 1] = rgba[src + x * 4 + 1];
      out[(y * w + x) * 3 + 2] = rgba[src + x * 4 + 2];
    }
  }
  return out;
}
function png(rgb, w, h, file) {
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", "-", "-frames:v", "1", file], { input: rgb, maxBuffer: 1 << 30 });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Runs before the page's own scripts: keeps every canvas that gets a 2D context. */
const CANVAS_SPY = `(() => {
  const list = (window.__probeCanvases = []);
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opts) {
    const ctx = get.call(this, type, opts);
    if (type === "2d" && ctx && !list.includes(this)) list.push(this);
    return ctx;
  };
})();`;

mkdirSync(OUT, { recursive: true });
const probeFile = join(OUT, "probe.json");
const record = existsSync(probeFile) ? JSON.parse(readFileSync(probeFile, "utf8")) : { what: "flake-probe.mjs: one frame over many page loads", script: SCRIPT, page: settings, frame: FRAME, loads: [] };
const seen = new Set(record.loads.flatMap((l) => (l.frames ? Object.entries(l.frames).map(([f, m]) => `${l.case}-${f}-${m.woven}`) : [`case-${record.frame}-${l.woven}`])));

let vite = null;
const viteLog = [];
const collector = await startCollector({});
async function ensureVite() {
  if (vite) return;
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log: (l) => viteLog.push(`${new Date().toISOString()} ${l}`) });
}

try {
  for (let run = 0; run < RUNS; run++) {
    let lock = null;
    if (LOCK) {
      for (let i = 0; ; i++) {
        lock = takeDirLock(resolve(LOCK));
        if (lock.ok) break;
        if (i === 0) console.log("render lock held; waiting");
        await sleep(15_000);
      }
    }
    const profileDir = mkdtempSync(join(tmpdir(), "flake-probe-"));
    let chrome = null;
    try {
      if (FRESH_VITE && vite) {
        await stopProcess(vite.proc).catch(() => {});
        vite = null;
      }
      const viteStart = Date.now();
      const viteWasUp = !!vite;
      await ensureVite();
      const viteMs = Date.now() - viteStart;
      chrome = await startChrome({ profileDir, log: () => {} });
      let page = null;
      let logs = [];
      for (let load = 0; load < LOADS * CASES.length; load++) {
        const C = CASES[load % CASES.length];
        const s = C.s;
        const url = `${vite.url}?${BASE}${C.settings ? `&${C.settings}` : ""}`;
        logs = [];
        const viteFrom = viteLog.length;
        const t0 = Date.now();
        if (!page) {
          page = await CdpPage.open(chrome.cdp, "about:blank");
          page.onLog((l) => logs.push(l));
          // every 2D canvas the page makes, kept so its pixels can be hashed after the capture
          await page.send("Page.addScriptToEvaluateOnNewDocument", { source: CANVAS_SPY });
        }
        await page.send("Page.navigate", { url });
        await sleep(WAIT_MS);
        for (let i = 0; ; i++) {
          if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
          if (i > 600) throw new Error("the page did not start");
          await sleep(100);
        }
        const tStarted = Date.now() - t0;
        const info = await page.call("ready", 60_000);
        const tReady = Date.now() - t0;
        if (info.warnings.length) throw new Error(`the page refused ${info.warnings.join("; ")}`);
        const gl = await page.evaluate(`(() => {
          const c = document.querySelector("canvas");
          const g = c && (c.getContext("webgl2") || c.getContext("webgl"));
          if (!g) return null;
          const d = g.getExtension("WEBGL_debug_renderer_info");
          return { renderer: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER), version: g.getParameter(g.VERSION), lost: g.isContextLost(), canvases: document.querySelectorAll("canvas").length, fonts: [...document.fonts].map((f) => f.family + ":" + f.status).join(",") };
        })()`).catch((e) => ({ error: String(e) }));
        await page.call("setCatShown", false);
        await page.call("resetCat");
        if (s) await page.call("setShow", { timeline: { fps: s.fps, cycleFrames: s.cycleFrames, hologram: s.hologram } });
        await page.call("enter");
        let want = collector.expect(`warm-${run}-${load}`, ["quilt", "canvas"]);
        await page.call("capture", { url: collector.url, tag: `warm-${run}-${load}`, quilt: true, canvas: true });
        await want;
        const first = s ? (s.prerollCycles ?? 1) * s.cycleFrames : 0;
        const fps = s ? s.fps : 30;
        const frames = {};
        let firstShot = null;
        for (const F of C.frames) {
          const k = first + Number(F);
          await page.call("step", { frameMs: (k * 1000) / fps, toStep: Math.round((k * 60) / fps), play: null });
          const tag = `f-${run}-${load}-${F}`;
          want = collector.expect(tag, ["quilt", "canvas"]);
          await page.call("capture", { url: collector.url, tag, quilt: true, canvas: true });
          const got = await want;
          const quilt = Buffer.from(got.quilt.data);
          const woven = topFirstRgb(Buffer.from(got.canvas.data), got.canvas.width, got.canvas.height);
          frames[F] = { woven: md5(woven), quilt: md5(quilt) };
          const key = `${C.name}-${F}-${frames[F].woven}`;
          if (!seen.has(key)) {
            seen.add(key);
            png(woven, got.canvas.width, got.canvas.height, join(OUT, `${C.name}-f${F}-${frames[F].woven.slice(0, 8)}-woven.png`));
            writeFileSync(join(OUT, `${C.name}-f${F}-${frames[F].woven.slice(0, 8)}-quilt.rgba`), quilt);
          }
          firstShot ??= frames[F];
        }
        // the 2D canvases' pixels (read only after the capture: reading may change how Chrome keeps a canvas)
        const canvases = await page.evaluate(`(async () => {
          const out = [];
          for (const c of window.__probeCanvases || []) {
            const ctx = c.getContext("2d");
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            const h = await crypto.subtle.digest("SHA-256", d);
            out.push(c.width + "x" + c.height + ":" + [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join(""));
          }
          return out;
        })()`).catch((e) => [String(e)]);
        const rec = {
          canvases,
          at: new Date().toISOString(), case: C.name, run, load, cold: load === 0, viteWasUp, viteMs, tStarted, tReady,
          frames, woven: firstShot.woven, good: GOOD ? firstShot.woven === GOOD : null, gl,
          pageLog: logs.slice(0, 40), viteLog: viteLog.slice(viteFrom, viteFrom + 40),
        };
        record.loads.push(rec);
        writeFileSync(probeFile, JSON.stringify(record, null, 2) + "\n");
        console.log(`run ${run} load ${load} ${C.name}: woven ${Object.values(frames).map((x) => x.woven.slice(0, 8)).join(" ")}${GOOD ? (rec.good ? " good" : " OFF") : ""} (ready ${tReady} ms${viteWasUp ? "" : `, vite started ${viteMs} ms`})`);
        await page.call("exit");
      }
    } finally {
      if (chrome) await stopProcess(chrome.proc).catch(() => {});
      rmSync(profileDir, { recursive: true, force: true });
      lock?.release();
    }
  }
} finally {
  if (vite) await stopProcess(vite.proc).catch(() => {});
  await collector.close().catch(() => {});
}
// for each case: how many loads gave each picture (by its first frame)
const by = {};
for (const l of record.loads) {
  const k = `${l.case ?? "case"} ${l.woven}`;
  by[k] = (by[k] ?? 0) + 1;
}
console.log(`${record.loads.length} loads:\n${Object.entries(by).map(([k, n]) => `  ${k} x${n}`).join("\n")}`);
