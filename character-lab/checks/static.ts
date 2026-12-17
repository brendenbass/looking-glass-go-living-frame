/**
 * Static checks on an entry folder: file types, imports, forbidden globals, strict type-check and
 * line counts. These read source files; they never run the entry.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { CheckResult } from "./report";

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const ALLOWED_EXTENSIONS = [".ts", ".md"];

const FORBIDDEN: Array<[RegExp, string]> = [
  [/(?<![.\w$])(document|window|navigator|location|localStorage|sessionStorage)\s*[.[]/, "DOM/global access"],
  [/(?<![.\w$])globalThis\b/, "globalThis"],
  [/(?<![.\w$])process\s*[.[]/, "process"],
  [/\bMath\s*\.\s*random\b/, "Math.random"],
  [/\bDate\s*\.\s*now\b/, "Date.now"],
  [/\bnew\s+Date\b/, "new Date"],
  [/(?<![.\w$])performance\s*\.\s*now\b/, "performance.now"],
  [/(?<![.\w$])(requestAnimationFrame|setTimeout|setInterval|queueMicrotask)\s*\(/, "timers"],
  [/(?<![.\w$])(fetch|eval|require)\s*\(/, "fetch/eval/require"],
  [/\bnew\s+Function\b/, "new Function"],
  [/(?<![.\w$])import\s*\(/, "dynamic import"],
  [/(?<![.\w$])(XMLHttpRequest|WebSocket|Worker|SharedArrayBuffer)\b/, "network/threads"],
];

/** Glow rules: post-processing, render targets, screen-space shader code, other light types. Scanned with strings kept (shaders live in strings). */
const SCREEN_SPACE: Array<[RegExp, string]> = [
  [/\b(EffectComposer|RenderPass|ShaderPass|UnrealBloomPass|BloomPass|OutlinePass|OutlineEffect|OutputPass|SSAOPass|BokehPass)\b/, "post-processing"],
  [/\b(WebGLRenderer|WebGLRenderTarget|WebGLCubeRenderTarget|setRenderTarget|readPixels)\b/, "renderer or render target"],
  [/\b(onBeforeRender|onAfterRender)\b/, "render hooks"],
  [/\bgl_FragCoord\b/, "screen-space shader (gl_FragCoord)"],
  [/\b(DirectionalLight|SpotLight|AmbientLight|HemisphereLight|RectAreaLight|LightProbe)\b/, "light other than PointLight"],
];

export interface SourceFile {
  path: string;
  rel: string;
  text: string;
}

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = lstatSync(full);
    if (st.isDirectory()) walk(full, out);
    else out.push(full);
  }
}

/**
 * Returns the text with comments blanked (`code`) and with comments and string contents blanked
 * (`bare`). Line structure is preserved so line numbers stay correct.
 */
export function stripSource(text: string): { code: string; bare: string } {
  let code = "";
  let bare = "";
  let i = 0;
  const n = text.length;
  const blank = (ch: string) => (ch === "\n" ? "\n" : " ");
  while (i < n) {
    const c = text[i]!;
    const d = text[i + 1];
    if (c === "/" && d === "/") {
      while (i < n && text[i] !== "\n") {
        code += " ";
        bare += " ";
        i++;
      }
    } else if (c === "/" && d === "*") {
      while (i < n && !(text[i] === "*" && text[i + 1] === "/")) {
        code += blank(text[i]!);
        bare += blank(text[i]!);
        i++;
      }
      code += "  ";
      bare += "  ";
      i += 2;
    } else if (c === '"' || c === "'" || c === "`") {
      code += c;
      bare += c;
      i++;
      while (i < n && text[i] !== c) {
        if (text[i] === "\\" && i + 1 < n) {
          code += text[i]! + text[i + 1]!;
          bare += "  ";
          i += 2;
          continue;
        }
        if (c !== "`" && text[i] === "\n") break;
        code += text[i]!;
        bare += blank(text[i]!);
        i++;
      }
      if (i < n) {
        code += text[i]!;
        bare += text[i]!;
        i++;
      }
    } else {
      code += c;
      bare += c;
      i++;
    }
  }
  return { code, bare };
}

export function readEntrySources(dirAbs: string): { files: string[]; sources: SourceFile[] } {
  const files: string[] = [];
  walk(dirAbs, files);
  files.sort();
  const sources = files
    .filter((f) => f.endsWith(".ts"))
    .map((path) => ({ path, rel: relative(PROJECT_ROOT, path), text: readFileSync(path, "utf8") }));
  return { files, sources };
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === "\n") line++;
  return line;
}

export interface StaticResult {
  checks: CheckResult[];
  records: Record<string, number>;
}

export function runStaticChecks(entryId: string, dirAbs: string, options: { typecheck?: boolean } = {}): StaticResult {
  const checks: CheckResult[] = [];
  const add = (id: string, label: string, ok: boolean, value: string, detail?: unknown) =>
    checks.push({ id, group: "entry", label, status: ok ? "pass" : "fail", value, detail });

  if (!existsSync(dirAbs)) {
    add("entry.files", "files: .ts/.md inside the folder", false, `missing folder ${dirAbs}`);
    return { checks, records: {} };
  }
  const { files, sources } = readEntrySources(dirAbs);

  // Files
  const badFiles = files.filter((f) => {
    const st = lstatSync(f);
    return st.isSymbolicLink() || !ALLOWED_EXTENSIONS.some((ext) => f.endsWith(ext));
  });
  add(
    "entry.files",
    "files: .ts/.md inside the folder",
    badFiles.length === 0,
    badFiles.length === 0 ? `${files.length} files` : `not allowed: ${badFiles.map((f) => relative(dirAbs, f)).join(", ")}`,
  );

  // Imports
  const apiPath = resolve(PROJECT_ROOT, "src/api");
  const badImports: string[] = [];
  for (const src of sources) {
    const { code } = stripSource(src.text);
    const patterns = [/\bfrom\s*(["'])([^"'\n]+)\1/g, /\bimport\s*(["'])([^"'\n]+)\1/g];
    for (const re of patterns) {
      for (const m of code.matchAll(re)) {
        const spec = m[2]!;
        const where = `${src.rel}:${lineOf(code, m.index ?? 0)} "${spec}"`;
        if (spec === "three") continue;
        if (spec.startsWith("three/addons/") && !/^three\/addons\/(postprocessing|effects)\//.test(spec)) continue;
        if (spec.startsWith(".")) {
          const target = resolve(dirname(src.path), spec).replace(/\.ts$/, "");
          if (target === apiPath) continue;
          if (target === dirAbs || target.startsWith(dirAbs + sep)) continue;
        }
        badImports.push(where);
      }
    }
  }
  add(
    "entry.imports",
    "imports: three, three/addons (no post), src/api, own folder",
    badImports.length === 0,
    badImports.length === 0 ? "ok" : badImports.slice(0, 5).join("; ") + (badImports.length > 5 ? " ..." : ""),
    badImports,
  );

  // Forbidden globals
  const hits: string[] = [];
  for (const src of sources) {
    const { bare } = stripSource(src.text);
    for (const [re, label] of FORBIDDEN) {
      const g = new RegExp(re.source, "g");
      for (const m of bare.matchAll(g)) hits.push(`${src.rel}:${lineOf(bare, m.index ?? 0)} ${label}`);
    }
  }
  add(
    "entry.source",
    "source rules (no DOM, timers, Math.random...)",
    hits.length === 0,
    hits.length === 0 ? "ok" : hits.slice(0, 5).join("; ") + (hits.length > 5 ? " ..." : ""),
    hits,
  );

  // Glow rules (strings kept: shader source lives in strings)
  const glowHits: string[] = [];
  for (const src of sources) {
    const { code } = stripSource(src.text);
    for (const [re, label] of SCREEN_SPACE) {
      const g = new RegExp(re.source, "g");
      for (const m of code.matchAll(g)) glowHits.push(`${src.rel}:${lineOf(code, m.index ?? 0)} ${label} (${m[0]})`);
    }
  }
  add(
    "entry.glow",
    "glow rules (no post, screen space, other lights)",
    glowHits.length === 0,
    glowHits.length === 0 ? "ok" : glowHits.slice(0, 4).join("; ") + (glowHits.length > 4 ? " ..." : ""),
    glowHits,
  );

  // Type-check
  if (options.typecheck !== false) {
    const tc = typecheckEntry(entryId, dirAbs);
    add("entry.typecheck", "typecheck (TypeScript strict)", tc.ok, tc.ok ? "ok" : tc.summary, tc.output);
  }

  // Records
  let lines = 0;
  let codeLines = 0;
  let bytes = 0;
  for (const src of sources) {
    const textLines = src.text.split("\n");
    lines += src.text.endsWith("\n") ? textLines.length - 1 : textLines.length;
    bytes += Buffer.byteLength(src.text);
    const { code } = stripSource(src.text);
    codeLines += code.split("\n").filter((l) => l.trim().length > 0).length;
  }
  return {
    checks,
    records: { sourceFiles: sources.length, sourceLines: lines, codeLines, sourceBytes: bytes },
  };
}

export function typecheckEntry(entryId: string, dirAbs: string): { ok: boolean; summary: string; output: string } {
  const cacheDir = resolve(PROJECT_ROOT, "node_modules/.cache/character-lab");
  mkdirSync(cacheDir, { recursive: true });
  const configPath = join(cacheDir, `tsconfig.${entryId.replace(/[^\w-]/g, "_")}.json`);
  const rel = (p: string) => relative(cacheDir, p).split(sep).join("/");
  writeFileSync(
    configPath,
    JSON.stringify(
      {
        extends: rel(resolve(PROJECT_ROOT, "tsconfig.json")),
        compilerOptions: { types: [], noEmit: true },
        include: [rel(resolve(PROJECT_ROOT, "src/api.ts")), `${rel(dirAbs)}/**/*.ts`],
      },
      null,
      2,
    ),
  );
  const tsc = resolve(PROJECT_ROOT, "node_modules/.bin/tsc");
  try {
    execFileSync(tsc, ["-p", configPath, "--pretty", "false"], { cwd: PROJECT_ROOT, encoding: "utf8", stdio: "pipe" });
    return { ok: true, summary: "ok", output: "" };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; message?: string };
    const output = `${e.stdout ?? ""}${e.stderr ?? ""}` || String(e.message);
    const lines = output.split("\n").filter((l) => l.includes("error"));
    return { ok: false, summary: `${lines.length} error(s): ${lines[0] ?? output.slice(0, 200)}`, output };
  } finally {
    rmSync(configPath, { force: true });
  }
}
