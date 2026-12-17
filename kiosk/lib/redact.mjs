// Keeping the camera password out of every log line, status reply and error message.
//
// Camera addresses look like rtsp://USER:PASSWORD@192.168.1.50:8554/ch2. Owners paste
// passwords as they are shown in the app, so a password may contain "@", "/" or ":".
// The user-and-password part is therefore everything between "://" and the LAST "@".

const URL_WITH_USERINFO = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/is;

function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Splits a stream address into its parts without trusting URL parsing.
 * Returns null when it is not a scheme://... address.
 */
export function splitStreamUrl(raw) {
  if (typeof raw !== "string") return null;
  const m = URL_WITH_USERINFO.exec(raw.trim());
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  const rest = m[2];
  // The host part never contains "@"; the password might. So split at the last "@" that
  // comes before the path's first "/" after it... but a password may hold "/" too, so we
  // simply take the last "@" in the whole string.
  const at = rest.lastIndexOf("@");
  let user = "";
  let pass = "";
  let hasUserinfo = false;
  let hostPart = rest;
  if (at >= 0) {
    hasUserinfo = true;
    const userinfo = rest.slice(0, at);
    hostPart = rest.slice(at + 1);
    const colon = userinfo.indexOf(":");
    if (colon >= 0) {
      user = userinfo.slice(0, colon);
      pass = userinfo.slice(colon + 1);
    } else {
      user = userinfo;
    }
  }
  const slash = hostPart.indexOf("/");
  const authority = slash >= 0 ? hostPart.slice(0, slash) : hostPart;
  const pathAndQuery = slash >= 0 ? hostPart.slice(slash) : "";
  return { scheme, user, pass, hasUserinfo, authority, pathAndQuery, hostPart };
}

/** The address as it may be shown anywhere: rtsp://***@192.168.1.50:8554/ch2 */
export function displayUrl(raw) {
  const p = splitStreamUrl(raw);
  if (!p) return "(not a stream address)";
  return `${p.scheme}://${p.hasUserinfo ? "***@" : ""}${p.hostPart}`;
}

/**
 * The address in the form MediaMTX needs: user and password percent-encoded exactly once,
 * whether or not the owner already encoded them.
 */
export function normalizeStreamUrl(raw) {
  const p = splitStreamUrl(raw);
  if (!p) return null;
  if (!p.hasUserinfo) return `${p.scheme}://${p.hostPart}`;
  const user = encodeURIComponent(safeDecode(p.user));
  const pass = p.pass === "" ? "" : `:${encodeURIComponent(safeDecode(p.pass))}`;
  return `${p.scheme}://${user}${pass}@${p.hostPart}`;
}

/** Every spelling of the secret parts of an address, for exact-match redaction. */
export function secretsOfUrl(raw) {
  const p = splitStreamUrl(raw);
  if (!p) return [];
  const out = new Set();
  if (p.pass) {
    out.add(p.pass);
    out.add(safeDecode(p.pass));
    out.add(encodeURIComponent(safeDecode(p.pass)));
  }
  if (p.hasUserinfo) {
    const userinfo = p.pass ? `${p.user}:${p.pass}` : p.user;
    out.add(userinfo);
    const norm = normalizeStreamUrl(raw);
    if (norm) out.add(norm);
    out.add(raw.trim());
  }
  return [...out].filter((s) => typeof s === "string" && s.length > 0);
}

// Any scheme://userinfo@ in free text. Userinfo here stops at whitespace, quotes or "/"
// because in free text we cannot know where a password ends; the exact-match pass above
// handles passwords with odd characters.
const GENERIC_USERINFO = /([a-z][a-z0-9+.-]*:\/\/)[^\s"'<>\/@]+@/gi;

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const WORD_CHAR = /^[\p{L}\p{N}]$/u;

/**
 * The pattern for one secret, matched only where it stands alone: a secret that starts (or ends)
 * with a letter or digit must not have another letter or digit right before (or after) it. So a
 * password made of digits is masked on its own or inside an address (between ":" and "@"), but
 * not inside a longer number such as a screen size, where masking it would hint at the password.
 * Added 2026-11-27 after the log showed a screen size with part of it masked.
 */
function secretPattern(s) {
  const chars = Array.from(s);
  const before = WORD_CHAR.test(chars[0]) ? "(?<![\\p{L}\\p{N}])" : "";
  const after = WORD_CHAR.test(chars[chars.length - 1]) ? "(?![\\p{L}\\p{N}])" : "";
  return `${before}${escapeRegExp(s)}${after}`;
}

/**
 * Returns a function that removes the given secrets (and any user:password@ in an address)
 * from a piece of text. A secret is removed only where it stands alone (see secretPattern); the
 * user-and-password part of any scheme://user:pass@ address is removed by pattern regardless.
 * Secrets shorter than 3 characters are only removed inside addresses.
 */
export function makeRedactor(secrets = []) {
  const list = [...new Set(secrets.filter((s) => typeof s === "string" && s.length >= 3))].sort(
    (a, b) => b.length - a.length,
  );
  const exact = list.length > 0 ? new RegExp(list.map(secretPattern).join("|"), "gu") : null;
  const fn = (text) => {
    if (text === undefined || text === null) return text;
    let s = String(text);
    // Addresses we know first, so their user part is hidden too, then loose passwords.
    if (exact) s = s.replace(exact, (m) => (m.includes("://") ? displayUrl(m) : "***"));
    s = s.replace(GENERIC_USERINFO, "$1***@");
    return s;
  };
  fn.addSecrets = (more) => makeRedactor([...list, ...more]);
  return fn;
}

/** Deep-copies a JSON-able value with every string passed through the redactor. */
export function redactDeep(value, redact) {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, redact));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactDeep(v, redact);
    return out;
  }
  return value;
}
