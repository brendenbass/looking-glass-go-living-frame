export type LogSink = (line: string) => void;

export interface Logger {
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

/** Anything that looks like a Cerebras key or a bearer header, whatever its source. */
const KEY_PATTERNS = [/csk-[A-Za-z0-9_\-]{4,}/g, /Bearer\s+[A-Za-z0-9_\-.]{8,}/gi];

/** Removes known secrets and key-shaped strings from a line of text. */
export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) out = out.split(secret).join("[REDACTED]");
  }
  for (const pattern of KEY_PATTERNS) out = out.replace(pattern, "[REDACTED]");
  return out;
}

function stringify(data: unknown): string {
  if (data === undefined) return "";
  if (data instanceof Error) return ` ${data.name}: ${data.message}`;
  try {
    return " " + JSON.stringify(data);
  } catch {
    return " [unserialisable]";
  }
}

/**
 * Every line goes through redact() before it reaches the sink, so the API key cannot be
 * logged even if it ends up inside an error message.
 */
export function createLogger(opts: { secrets?: readonly string[]; sink?: LogSink } = {}): Logger {
  const secrets = (opts.secrets ?? []).filter((s) => s.length > 0);
  const sink: LogSink = opts.sink ?? ((line) => process.stderr.write(line + "\n"));
  const write = (level: string, message: string, data?: unknown) => {
    sink(redact(`${new Date().toISOString()} ${level} ${message}${stringify(data)}`, secrets));
  };
  return {
    info: (m, d) => write("info ", m, d),
    warn: (m, d) => write("warn ", m, d),
    error: (m, d) => write("error", m, d),
  };
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };
