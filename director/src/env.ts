import fs from "node:fs";
import { parseEnv } from "node:util";

/**
 * Reads director/.env.local (if present) and overlays the real environment on top, so a
 * variable set in the shell wins over the file. Returns a plain object; process.env is not
 * modified, which keeps the key out of child processes.
 */
export function loadEnv(envFilePath: string, base: NodeJS.ProcessEnv = process.env): {
  env: Record<string, string | undefined>;
  fileFound: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  let fromFile: Record<string, string> = {};
  let fileFound = false;
  if (fs.existsSync(envFilePath)) {
    fileFound = true;
    fromFile = parseEnv(fs.readFileSync(envFilePath, "utf8")) as Record<string, string>;
    const mode = fs.statSync(envFilePath).mode;
    if ((mode & 0o077) !== 0) {
      warnings.push(`${envFilePath} is readable by other users; consider: chmod 600 ${envFilePath}`);
    }
  }
  const env: Record<string, string | undefined> = { ...fromFile };
  for (const [k, v] of Object.entries(base)) {
    if (v !== undefined && v !== "") env[k] = v;
  }
  return { env, fileFound, warnings };
}
