// Where a command-line tool is: its own variable (FFMPEG=/path/to/ffmpeg), then Homebrew on Apple
// silicon and on Intel, then the PATH.
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

export function findTool(name, env = process.env) {
  const own = env[name.toUpperCase()];
  if (own) return own;
  for (const dir of ["/opt/homebrew/bin", "/usr/local/bin", ...(env.PATH ?? "").split(delimiter)]) {
    if (dir && existsSync(join(dir, name))) return join(dir, name);
  }
  return name; // not found: the error then names the tool
}
