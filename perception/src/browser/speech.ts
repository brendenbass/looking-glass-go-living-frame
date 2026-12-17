/**
 * Optional on-device speech-to-text with Chrome's Web Speech API, used only in its local mode.
 *
 * Why this is safe to offer:
 *  - With `processLocally = true` the spec requires recognition "MUST be performed locally on
 *    the user's device"; if that is not possible the session fails (error
 *    "service-not-allowed", or "language-not-supported" in current Chromium) instead of
 *    falling back to a server. Chromium builds the request with cloud fallback disabled when
 *    processLocally is set.
 *  - We never start a session unless the browser has the `processLocally` attribute and
 *    `SpeechRecognition.available({ processLocally: true })` answers "available". Without
 *    that attribute, setting it would silently do nothing and Chrome's default engine sends
 *    audio to Google's servers, so an unsupported browser simply gets no transcripts.
 *  - processLocally is never set back to false.
 *
 * Limits: Chrome's on-device engine reports a fixed confidence of 1, so the gate in
 * core/audio/heard.ts also checks the sound classifier's speech score. The language pack
 * (about 60 MB, shared by all sites) must be installed once with installOnDeviceSpeech(),
 * which needs a user gesture.
 */

export type SpeechAvailability = "unsupported" | "unavailable" | "downloadable" | "downloading" | "available";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null;
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionCtor {
  new (): SpeechRecognitionLike;
  available?(o: { langs: string[]; processLocally: boolean }): Promise<string>;
  install?(o: { langs: string[]; processLocally: boolean }): Promise<boolean>;
  prototype: object;
}

/** The SpeechRecognition constructor, only if it supports local-only processing. */
export function localSpeechCtor(): SpeechRecognitionCtor | undefined {
  const g = globalThis as unknown as { SpeechRecognition?: SpeechRecognitionCtor };
  const C = g.SpeechRecognition;
  if (!C || typeof C.available !== "function" || typeof C.install !== "function") return undefined;
  if (!("processLocally" in C.prototype)) return undefined;
  return C;
}

export async function onDeviceSpeechAvailability(lang: string): Promise<SpeechAvailability> {
  const C = localSpeechCtor();
  if (!C) return "unsupported";
  try {
    const s = await C.available!({ langs: [lang], processLocally: true });
    return s === "available" || s === "downloadable" || s === "downloading" ? s : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Install the on-device language pack. Must be called from a user gesture (a click). */
export async function installOnDeviceSpeech(lang: string): Promise<boolean> {
  const C = localSpeechCtor();
  if (!C) return false;
  return C.install!({ langs: [lang], processLocally: true });
}

export interface RecognizerCallbacks {
  onFinal(text: string, confidence: number): void;
  onState(state: "listening" | "idle" | "error", note: string): void;
}

/** Continuous local recognition on a given microphone track. */
export class OnDeviceRecognizer {
  private rec: SpeechRecognitionLike | undefined;
  private wanted = false;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;

  constructor(
    private readonly lang: string,
    private readonly cb: RecognizerCallbacks,
  ) {}

  get running(): boolean {
    return !!this.rec;
  }

  async start(track: MediaStreamTrack): Promise<void> {
    this.wanted = true;
    if (this.rec) return;
    const C = localSpeechCtor();
    if (!C) {
      this.cb.onState("error", "this browser cannot guarantee on-device recognition");
      return;
    }
    const availability = await onDeviceSpeechAvailability(this.lang);
    if (availability !== "available") {
      this.cb.onState("error", availability === "downloadable" ? "on-device language pack not installed" : `on-device recognition ${availability}`);
      return;
    }
    if (!this.wanted || this.rec) return;
    const rec = new C();
    rec.processLocally = true;
    if (rec.processLocally !== true) {
      this.cb.onState("error", "could not enable local-only processing");
      return;
    }
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        const alt = r[0];
        if (r.isFinal && alt && alt.transcript.trim()) this.cb.onFinal(alt.transcript, alt.confidence);
      }
    };
    rec.onerror = (e) => {
      const fatal = e.error === "service-not-allowed" || e.error === "language-not-supported" || e.error === "not-allowed";
      if (fatal) {
        this.wanted = false;
        this.cb.onState("error", `on-device recognition refused (${e.error})`);
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        this.failures++;
      }
    };
    rec.onend = () => {
      this.rec = undefined;
      // Chrome ends continuous sessions now and then; restart while still wanted.
      if (this.wanted && this.failures < 5) {
        this.restartTimer = setTimeout(() => void this.start(track), 500);
      } else {
        this.cb.onState(this.wanted ? "error" : "idle", this.wanted ? "recognition keeps failing" : "");
      }
    };
    this.rec = rec;
    try {
      rec.start(track);
      this.cb.onState("listening", "");
    } catch (err) {
      this.rec = undefined;
      this.cb.onState("error", err instanceof Error ? err.message : String(err));
    }
  }

  stop(): void {
    this.wanted = false;
    if (this.restartTimer !== undefined) clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
    const rec = this.rec;
    this.rec = undefined;
    if (rec) {
      rec.onend = null;
      rec.onresult = null;
      rec.abort();
    }
    this.failures = 0;
    this.cb.onState("idle", "");
  }
}
