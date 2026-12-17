/**
 * The network camera's stream, received over WebRTC with WHEP (WebRTC-HTTP Egress Protocol).
 *
 * One `NetworkFeed` is one connection at a time to the relay's WHEP endpoint (the launcher's
 * `POST /camera/whep` on this page's origin, which relays the Aqara G100's RTSP stream). It is
 * shared by the camera and the microphone: whichever of the two is on keeps it open
 * (`acquire` / `release`). It reconnects by itself, forever, with a back-off.
 *
 * The exchange (WHEP, RFC 9725): POST the SDP offer (`Content-Type: application/sdp`); `201`
 * with the SDP answer as the body and maybe a `Location` header (DELETE it when closing); the
 * launcher answers `503` with JSON `{"error": "<plain sentence>"}` while the camera is not ready.
 * Everything runs on this Mac, so no STUN or TURN server is used.
 *
 * Privacy: frames and sound arrive from the camera over the home network and stay in this page
 * (MediaPipe reads them in memory). Nothing is stored or sent anywhere; the only requests are
 * the offer, and the DELETE when closing.
 */

export type FeedState = "idle" | "connecting" | "connected" | "retrying";
export type FeedUser = "camera" | "microphone";

/** The parts of a NetworkFeed that Senses uses (a fake stands in for it in tests). */
export interface FeedLike {
  readonly state: FeedState;
  /** The last problem, as a plain sentence ("" when none). */
  readonly error: string;
  /** Video-only and audio-only streams of the current connection (null unless connected and present). */
  readonly video: MediaStream | null;
  readonly audio: MediaStream | null;
  /** When the next attempt starts and when the current connection came up (performance.now() ms; 0 = none). */
  readonly retryAt: number;
  readonly connectedAt: number;
  /** Connections made so far. */
  readonly connections: number;
  acquire(user: FeedUser): void;
  release(user: FeedUser): void;
  /** Drop the current connection and start a fresh one after the back-off (ignored unless connecting or connected). */
  reconnect(reason: string): void;
  onChange(cb: () => void): () => void;
}

type Timer = ReturnType<typeof setTimeout>;

export interface FeedDeps {
  fetch(url: string, init: RequestInit): Promise<Response>;
  createPeerConnection(config: RTCConfiguration): RTCPeerConnection;
  makeStream(tracks: MediaStreamTrack[]): MediaStream;
  /**
   * Keeps a remote audio track delivering samples to Web Audio. Chrome passes silence from a
   * remote WebRTC track to `createMediaStreamSource` unless the stream also plays in a media
   * element, so this holds it in a muted, playing `<audio>` (nothing is audible). Returns a disposer.
   */
  holdAudio(stream: MediaStream): () => void;
  setTimeout(fn: () => void, ms: number): Timer;
  clearTimeout(t: Timer): void;
  now(): number;
  /** Base for resolving a relative endpoint and Location header (the page's address). */
  baseUrl: string;
}

/** Waits before each new attempt after a failure: 2 s, 5 s, 10 s, then every 30 s, forever. */
export const BACKOFF_MS: readonly number[] = [2000, 5000, 10000, 30000];
/**
 * A connection that stayed up this long before failing starts the back-off from the beginning
 * again (2 s). One that fails sooner keeps climbing towards 30 s, so a link that keeps dropping
 * is not hammered.
 */
export const HEALTHY_RESET_MS = 10000;
/** Longest wait for the browser's own ICE candidates before sending the offer (on this Mac it takes milliseconds). */
export const ICE_GATHER_TIMEOUT_MS = 2000;
/** Longest wait for the relay's answer. */
export const REQUEST_TIMEOUT_MS = 10000;
/** Longest wait from the answer to a connected peer connection. */
export const CONNECT_TIMEOUT_MS = 15000;
/** A connection "disconnected" this long is given up and replaced. */
export const DISCONNECTED_GRACE_MS = 5000;

class FeedError extends Error {}

export function backoffDelay(failuresSoFar: number): number {
  return BACKOFF_MS[Math.min(Math.max(0, failuresSoFar), BACKOFF_MS.length - 1)]!;
}

/** Ask for the lowest playout delay the browser offers (standard `jitterBufferTarget`, ms; Chrome's older `playoutDelayHint`, s). */
export function requestLowLatency(receiver: RTCRtpReceiver): void {
  const r = receiver as RTCRtpReceiver & { jitterBufferTarget?: number | null; playoutDelayHint?: number };
  try {
    if ("jitterBufferTarget" in r) r.jitterBufferTarget = 0;
  } catch {
    // not supported here
  }
  try {
    r.playoutDelayHint = 0;
  } catch {
    // not supported here
  }
}

/** The plain sentence for an unsuccessful answer: the launcher's `{"error": ...}`, else the status. */
export async function describeHttpError(res: Response): Promise<string> {
  let text = "";
  try {
    text = await res.text();
  } catch {
    // no body
  }
  try {
    const j = JSON.parse(text) as { error?: unknown };
    if (typeof j.error === "string" && j.error.trim()) return j.error.trim().slice(0, 300);
  } catch {
    // not JSON
  }
  if (res.status === 503) return "the network camera is not ready yet";
  return `the camera relay answered ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`;
}

export class NetworkFeed implements FeedLike {
  state: FeedState = "idle";
  error = "";
  /** Failed attempts since the back-off last started over (picks the next wait). */
  failures = 0;
  /** Connections made so far, and peer connections created and closed (for leak checks). */
  connections = 0;
  peersCreated = 0;
  peersClosed = 0;
  /** When the current attempt started, when it got its answer and when it connected (deps.now() ms; 0 = not yet). */
  attemptStartedAt = 0;
  answeredAt = 0;
  connectedAt = 0;
  /** When the next attempt starts (deps.now() ms), 0 when none is scheduled. */
  retryAt = 0;
  readonly users = new Set<FeedUser>();
  readonly endpoint: string;

  private pc: RTCPeerConnection | null = null;
  /** The current attempt's streams, known from the answer; offered (video, audio) only once connected. */
  private videoStream: MediaStream | null = null;
  private audioStream: MediaStream | null = null;
  private location: string | null = null;
  private releaseAudio: (() => void) | null = null;
  private retryTimer: Timer | null = null;
  private watchTimer: Timer | null = null;
  private abort: AbortController | null = null;
  /** Bumped on every attempt and teardown, so late results of an old attempt are ignored. */
  private generation = 0;
  private readonly listeners = new Set<() => void>();

  constructor(url: string, private readonly deps: FeedDeps) {
    this.endpoint = new URL(url, deps.baseUrl).href;
  }

  get video(): MediaStream | null {
    return this.state === "connected" ? this.videoStream : null;
  }

  get audio(): MediaStream | null {
    return this.state === "connected" ? this.audioStream : null;
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  acquire(user: FeedUser): void {
    this.users.add(user);
    if (this.state === "idle") this.connect();
  }

  release(user: FeedUser): void {
    if (!this.users.delete(user) || this.users.size > 0) return;
    void this.shutdown();
  }

  /** Releases every user and closes the connection; resolves once the DELETE (if any) has been answered. */
  close(): Promise<void> {
    this.users.clear();
    return this.shutdown();
  }

  reconnect(reason: string): void {
    if (this.users.size === 0 || (this.state !== "connecting" && this.state !== "connected")) return;
    this.fail(reason);
  }

  private emit(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch (err) {
        console.error("[network camera] listener threw:", err);
      }
    }
  }

  private connect(): void {
    this.clearRetry();
    const gen = ++this.generation;
    this.state = "connecting";
    this.attemptStartedAt = this.deps.now();
    this.answeredAt = 0;
    this.connectedAt = 0;
    this.emit();
    void this.attempt(gen);
  }

  private async attempt(gen: number): Promise<void> {
    try {
      const pc = this.deps.createPeerConnection({ iceServers: [], bundlePolicy: "max-bundle" });
      this.peersCreated++;
      this.pc = pc;
      const videoTx = pc.addTransceiver("video", { direction: "recvonly" });
      const audioTx = pc.addTransceiver("audio", { direction: "recvonly" });
      requestLowLatency(videoTx.receiver);
      requestLowLatency(audioTx.receiver);
      pc.addEventListener("connectionstatechange", () => this.onPeerState(gen, pc));
      await pc.setLocalDescription(await pc.createOffer());
      await waitForIceGathering(pc, ICE_GATHER_TIMEOUT_MS, this.deps);
      if (gen !== this.generation) return;
      const offer = pc.localDescription?.sdp;
      if (!offer) throw new FeedError("the browser made no WebRTC offer");

      const abort = new AbortController();
      this.abort = abort;
      const timer = this.deps.setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
      let res: Response;
      try {
        res = await this.deps.fetch(this.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          body: offer,
          signal: abort.signal,
          cache: "no-store",
        });
      } catch (err) {
        if (abort.signal.aborted) throw new FeedError(`the camera relay did not answer within ${REQUEST_TIMEOUT_MS / 1000} s`);
        throw new FeedError(this.unreachable(err));
      } finally {
        this.deps.clearTimeout(timer);
        if (this.abort === abort) this.abort = null;
      }
      const location = res.headers.get("Location");
      const resolved = location ? this.resolve(location) : null;
      if (gen !== this.generation) {
        // Closed while the answer was on its way: end the session the relay just made.
        if (res.ok && resolved) void this.sendDelete(resolved);
        return;
      }
      if (res.status !== 201 && res.status !== 200) throw new FeedError(await describeHttpError(res));
      this.location = resolved;
      const answer = await res.text();
      if (gen !== this.generation) return;
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
      if (gen !== this.generation) return;
      this.answeredAt = this.deps.now();

      const video = receiving(videoTx) ? this.deps.makeStream([videoTx.receiver.track]) : null;
      const audio = receiving(audioTx) ? this.deps.makeStream([audioTx.receiver.track]) : null;
      if (!video && !audio) throw new FeedError("the camera relay answered without a picture or sound");
      this.videoStream = video;
      this.audioStream = audio;
      if (audio) this.releaseAudio = this.deps.holdAudio(audio);
      for (const s of [video, audio]) {
        for (const t of s?.getTracks() ?? []) t.addEventListener("ended", () => {
          if (gen === this.generation) this.fail("the network camera's stream ended");
        });
      }
      if (pc.connectionState === "connected") this.onPeerState(gen, pc);
      else this.arm(CONNECT_TIMEOUT_MS, gen, `could not connect to the network camera's stream within ${CONNECT_TIMEOUT_MS / 1000} s`);
    } catch (err) {
      if (gen !== this.generation) return;
      this.fail(err instanceof FeedError ? err.message : describe(err));
    }
  }

  private onPeerState(gen: number, pc: RTCPeerConnection): void {
    if (gen !== this.generation) return;
    switch (pc.connectionState) {
      case "connected":
        this.disarm();
        // Media is only offered once the relay has answered (tracks known) and the link is up.
        if (this.answeredAt > 0 && this.state !== "connected") {
          this.state = "connected";
          this.connectedAt = this.deps.now();
          this.connections++;
          this.error = "";
          this.emit();
        }
        break;
      case "disconnected":
        this.arm(DISCONNECTED_GRACE_MS, gen, "lost the network camera's stream (connection interrupted)");
        break;
      case "failed":
        this.fail("the connection to the network camera failed");
        break;
      case "closed":
        this.fail("the network camera closed the connection");
        break;
      default:
        break;
    }
  }

  private arm(ms: number, gen: number, reason: string): void {
    this.disarm();
    this.watchTimer = this.deps.setTimeout(() => {
      this.watchTimer = null;
      if (gen === this.generation) this.fail(reason);
    }, ms);
  }

  private disarm(): void {
    if (this.watchTimer !== null) this.deps.clearTimeout(this.watchTimer);
    this.watchTimer = null;
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) this.deps.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retryAt = 0;
  }

  /** Drops the current connection and schedules the next attempt (or goes idle if nobody wants it). */
  private fail(reason: string): void {
    const upFor = this.connectedAt > 0 ? this.deps.now() - this.connectedAt : 0;
    void this.teardown();
    if (this.users.size === 0) {
      this.state = "idle";
      this.emit();
      return;
    }
    if (upFor >= HEALTHY_RESET_MS) this.failures = 0;
    const delay = backoffDelay(this.failures);
    this.failures++;
    this.error = reason;
    this.state = "retrying";
    this.retryAt = this.deps.now() + delay;
    this.retryTimer = this.deps.setTimeout(() => {
      this.retryTimer = null;
      if (this.users.size > 0 && this.state === "retrying") this.connect();
    }, delay);
    this.emit();
  }

  private shutdown(): Promise<void> {
    const deleted = this.teardown();
    this.clearRetry();
    const changed = this.state !== "idle" || this.error !== "";
    this.state = "idle";
    this.error = "";
    this.failures = 0;
    if (changed) this.emit();
    return deleted;
  }

  /** Closes the peer connection, its tracks and the audio holder, and DELETEs the session. Resolves when the DELETE is answered. */
  private teardown(): Promise<void> {
    this.generation++;
    this.disarm();
    this.clearRetry();
    this.abort?.abort();
    this.abort = null;
    this.releaseAudio?.();
    this.releaseAudio = null;
    for (const s of [this.videoStream, this.audioStream]) for (const t of s?.getTracks() ?? []) t.stop();
    this.videoStream = null;
    this.audioStream = null;
    this.connectedAt = 0;
    this.answeredAt = 0;
    const pc = this.pc;
    this.pc = null;
    if (pc) {
      try {
        pc.close();
      } catch {
        // already closed
      }
      this.peersClosed++;
    }
    const location = this.location;
    this.location = null;
    return location ? this.sendDelete(location) : Promise.resolve();
  }

  private async sendDelete(url: string): Promise<void> {
    try {
      await this.deps.fetch(url, { method: "DELETE", cache: "no-store" });
    } catch {
      // The relay drops sessions whose peer has gone anyway.
    }
  }

  private resolve(location: string): string | null {
    try {
      return new URL(location, this.endpoint).href;
    } catch {
      return null;
    }
  }

  private unreachable(err: unknown): string {
    const sameOrigin = (() => {
      try {
        return new URL(this.endpoint).origin === new URL(this.deps.baseUrl).origin;
      } catch {
        return false;
      }
    })();
    const where = new URL(this.endpoint).pathname;
    return sameOrigin
      ? `could not reach the camera relay at ${where} (is the launcher running?)`
      : `could not reach the camera relay at ${this.endpoint} (${err instanceof Error ? err.message : String(err)})`;
  }
}

function receiving(t: RTCRtpTransceiver): boolean {
  const d = t.currentDirection;
  return (d === "recvonly" || d === "sendrecv") && t.receiver.track !== null && t.receiver.track !== undefined;
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs: number, deps: Pick<FeedDeps, "setTimeout" | "clearTimeout">): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = (): void => {
      deps.clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = (): void => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = deps.setTimeout(done, timeoutMs);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/** The muted `<audio>` that makes Chrome deliver a remote track's samples to Web Audio (see FeedDeps.holdAudio). */
export function holdAudioInElement(stream: MediaStream): () => void {
  const el = document.createElement("audio");
  el.muted = true;
  el.volume = 0;
  el.autoplay = true;
  el.setAttribute("aria-hidden", "true");
  el.dataset["networkCameraAudio"] = "";
  el.srcObject = stream;
  void el.play().catch(() => undefined);
  return () => {
    el.pause();
    el.srcObject = null;
    el.remove();
  };
}

/** A NetworkFeed on the browser's own WebRTC, fetch and timers. */
export function createBrowserFeed(url: string): NetworkFeed {
  return new NetworkFeed(url, {
    fetch: (u, init) => fetch(u, init),
    createPeerConnection: (config) => new RTCPeerConnection(config),
    makeStream: (tracks) => new MediaStream(tracks),
    holdAudio: holdAudioInElement,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    now: () => performance.now(),
    baseUrl: location.href,
  });
}
