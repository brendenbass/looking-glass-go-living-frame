// Timestamped log files in kiosk/logs/, rotated at about 5 MB keeping 3 old files.
// Every line goes through the redactor first, so a password never reaches a file.

import fs from "node:fs";
import path from "node:path";
import { LOG_LIMITS } from "./config.mjs";

function stamp(d = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}` +
    `${sign}${p(Math.floor(Math.abs(off) / 60))}${p(Math.abs(off) % 60)}`
  );
}

/** Moves file -> file.1 -> file.2 ... keeping `keep` old copies. */
export function rotateFiles(file, keep) {
  try {
    fs.rmSync(`${file}.${keep}`, { force: true });
  } catch {
    // nothing to remove
  }
  for (let i = keep - 1; i >= 1; i--) {
    try {
      fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`);
    } catch {
      // that copy did not exist
    }
  }
  try {
    fs.renameSync(file, `${file}.1`);
  } catch {
    // no current file
  }
}

export class RotatingLog {
  constructor(file, { maxBytes = LOG_LIMITS.maxBytes, keep = LOG_LIMITS.keep, redact = (s) => s, echo = false } = {}) {
    this.file = file;
    this.maxBytes = maxBytes;
    this.keep = keep;
    this.redact = redact;
    this.echo = echo;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      this.size = fs.statSync(file).size;
    } catch {
      this.size = 0;
    }
  }

  setRedactor(redact) {
    this.redact = redact;
  }

  write(line) {
    const text = `${stamp()} ${this.redact(String(line)).replace(/\s+$/, "")}\n`;
    if (this.size + text.length > this.maxBytes && this.size > 0) {
      rotateFiles(this.file, this.keep);
      this.size = 0;
    }
    try {
      fs.appendFileSync(this.file, text);
      this.size += Buffer.byteLength(text);
    } catch {
      // A full disk must not stop the frame.
    }
    if (this.echo) process.stdout.write(text);
  }
}

/** The launcher's own logger: info/warn/error lines with a level word. */
export function createLogger(log) {
  const fmt = (level, msg, extra) => {
    let line = `[${level}] ${msg}`;
    if (extra !== undefined) {
      try {
        line += ` ${typeof extra === "string" ? extra : JSON.stringify(extra)}`;
      } catch {
        // unprintable extra
      }
    }
    log.write(line);
  };
  return {
    info: (m, e) => fmt("info", m, e),
    warn: (m, e) => fmt("warn", m, e),
    error: (m, e) => fmt("error", m, e),
    log,
  };
}

/** Splits a stream of chunks into whole lines. */
export function lineSplitter(onLine) {
  let buf = "";
  return {
    push(chunk) {
      buf += chunk.toString("utf8");
      let i;
      while ((i = buf.search(/\r?\n|\r/)) >= 0) {
        const line = buf.slice(0, i);
        const m = /\r?\n|\r/.exec(buf.slice(i));
        buf = buf.slice(i + (m ? m[0].length : 1));
        if (line.length > 0) onLine(line);
      }
      if (buf.length > 64 * 1024) {
        onLine(buf);
        buf = "";
      }
    },
    flush() {
      if (buf.length > 0) onLine(buf);
      buf = "";
    },
  };
}
