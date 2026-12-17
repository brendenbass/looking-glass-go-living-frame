// One-line log records on stderr (the launcher writes them to kiosk/logs/homekit.log).
// Every line is redacted first: the setup code and the accessory id never reach a log, and
// neither does anything shaped like a setup code, an accessory id or a long hex key.

export type LogSink = (line: string) => void;

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

/** Shapes that must never be logged, whatever their source (the library's own messages too). */
const PATTERNS: readonly RegExp[] = [
  /\b\d{3}-\d{2}-\d{3}\b/g, // a HomeKit setup code
  /\b\d{8}\b/g, // a setup code without dashes
  /\b[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}\b/g, // an accessory id (MAC form)
  /\b[0-9A-Fa-f]{12}\b/g, // an accessory id without colons (the library's file names)
  /\b[0-9A-Fa-f]{32,}\b/g, // keys and other long hex
  /X-HM:\/\/[0-9A-Z]+/g, // a setup URI (encodes the setup code)
];

export function redact(text: string, secrets: readonly string[] = []): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join("[hidden]");
  for (const p of PATTERNS) out = out.replace(p, "[hidden]");
  return out;
}

export function createLogger(opts: { sink?: LogSink; secrets?: () => readonly string[] } = {}): Logger {
  const sink: LogSink = opts.sink ?? ((line) => process.stderr.write(line + "\n"));
  const write = (level: string, message: string) => {
    sink(redact(`${new Date().toISOString()} ${level} ${message}`, opts.secrets?.() ?? []));
  };
  return {
    info: (m) => write("info ", m),
    warn: (m) => write("warn ", m),
    error: (m) => write("error", m),
  };
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };

/** Short text for an unknown thrown value, for logs. */
export function describeError(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return String(err);
}
