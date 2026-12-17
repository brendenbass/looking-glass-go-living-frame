import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKOFF_MS, NetworkFeed, backoffDelay, type FeedDeps } from "../src/viewer/whep";

// ---- fakes: a WebRTC peer connection, tracks and streams, as much as NetworkFeed uses ----

type Listener = () => void;

class FakeTrack {
  readyState: "live" | "ended" = "live";
  stopped = false;
  private readonly listeners = new Map<string, Listener[]>();
  constructor(readonly kind: "audio" | "video") {}
  addEventListener(type: string, cb: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
  }
  stop(): void {
    this.stopped = true;
    this.readyState = "ended";
  }
  fire(type: string): void {
    for (const cb of this.listeners.get(type) ?? []) cb();
  }
}

class FakeTransceiver {
  currentDirection: string | null = null;
  readonly receiver: { track: FakeTrack; jitterBufferTarget: number | null; playoutDelayHint?: number };
  constructor(readonly kind: "audio" | "video", readonly direction: string) {
    this.receiver = { track: new FakeTrack(kind), jitterBufferTarget: null };
  }
}

class FakePC {
  static all: FakePC[] = [];
  /** How the next answers treat each kind ("recvonly" = media comes, "inactive" = rejected). */
  static answerDirections: Record<string, string> = { video: "recvonly", audio: "recvonly" };
  connectionState: RTCPeerConnectionState = "new";
  iceGatheringState: RTCIceGatheringState = "new";
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: { type: string; sdp: string } | null = null;
  closed = false;
  readonly transceivers: FakeTransceiver[] = [];
  private readonly listeners = new Map<string, Listener[]>();
  constructor(readonly config: RTCConfiguration) {
    FakePC.all.push(this);
  }
  addTransceiver(kind: "audio" | "video", init: { direction: string }): FakeTransceiver {
    const t = new FakeTransceiver(kind, init.direction);
    this.transceivers.push(t);
    return t;
  }
  addEventListener(type: string, cb: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
  }
  removeEventListener(type: string, cb: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((x) => x !== cb));
  }
  async createOffer(): Promise<{ type: string; sdp: string }> {
    return { type: "offer", sdp: `v=0 offer from pc ${FakePC.all.indexOf(this)}` };
  }
  async setLocalDescription(d: { type: string; sdp: string }): Promise<void> {
    this.localDescription = d;
    this.iceGatheringState = "complete";
  }
  async setRemoteDescription(d: { type: string; sdp: string }): Promise<void> {
    this.remoteDescription = d;
    for (const t of this.transceivers) t.currentDirection = FakePC.answerDirections[t.kind] ?? "recvonly";
  }
  close(): void {
    // A real close() fires no event.
    this.closed = true;
    this.connectionState = "closed";
  }
  setState(s: RTCPeerConnectionState): void {
    this.connectionState = s;
    for (const cb of this.listeners.get("connectionstatechange") ?? []) cb();
  }
  get last(): FakePC {
    return FakePC.all[FakePC.all.length - 1]!;
  }
}

interface FakeStream {
  tracks: FakeTrack[];
  getTracks(): FakeTrack[];
  getVideoTracks(): FakeTrack[];
  getAudioTracks(): FakeTrack[];
}

function makeStream(tracks: FakeTrack[]): FakeStream {
  return {
    tracks,
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
    getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
  };
}

const ANSWER = "v=0 answer";

function answer(location?: string): Response {
  return new Response(ANSWER, { status: 201, headers: { "Content-Type": "application/sdp", ...(location ? { Location: location } : {}) } });
}

function notReady(sentence = "The camera is still starting."): Response {
  return new Response(JSON.stringify({ error: sentence }), { status: 503, headers: { "Content-Type": "application/json" } });
}

interface Rig {
  feed: NetworkFeed;
  fetch: ReturnType<typeof vi.fn>;
  holds: { created: number; disposed: number };
  calls: () => { url: string; init: RequestInit }[];
  latest: () => FakePC;
}

/** `responses` are answered in order for POSTs; DELETEs always get 200. A function can throw (network error). */
function rig(responses: (Response | (() => Response | Promise<Response>))[]): Rig {
  const holds = { created: 0, disposed: 0 };
  const queue = [...responses];
  const fetch = vi.fn(async (_url: string, init: RequestInit): Promise<Response> => {
    if (init.method === "DELETE") return new Response(null, { status: 200 });
    const next = queue.shift();
    if (!next) throw new TypeError("Failed to fetch");
    return typeof next === "function" ? next() : next;
  });
  const deps: FeedDeps = {
    fetch: fetch as unknown as FeedDeps["fetch"],
    createPeerConnection: (config) => new FakePC(config) as unknown as RTCPeerConnection,
    makeStream: (tracks) => makeStream(tracks as unknown as FakeTrack[]) as unknown as MediaStream,
    holdAudio: () => {
      holds.created++;
      return () => {
        holds.disposed++;
      };
    },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    now: () => Date.now(),
    baseUrl: "http://localhost:5180/?kiosk=1",
  };
  const feed = new NetworkFeed("/camera/whep", deps);
  return {
    feed,
    fetch,
    holds,
    calls: () => fetch.mock.calls.map(([url, init]) => ({ url: url as string, init: init as RequestInit })),
    latest: () => FakePC.all[FakePC.all.length - 1]!,
  };
}

/** Lets the feed's promise chain run (fetch, descriptions) without moving the clock. */
const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  FakePC.all = [];
  FakePC.answerDirections = { video: "recvonly", audio: "recvonly" };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("NetworkFeed (WHEP client)", () => {
  it("connects: one receive-only peer connection, the SDP offer posted, the answer applied, low playout delay asked for", async () => {
    const r = rig([answer("/camera/whep/session/abc")]);
    const changes: string[] = [];
    r.feed.onChange(() => changes.push(r.feed.state));
    r.feed.acquire("camera");
    expect(r.feed.state).toBe("connecting");
    await settle();

    expect(FakePC.all).toHaveLength(1);
    const pc = r.latest();
    expect(pc.config.iceServers).toEqual([]);
    expect(pc.transceivers.map((t) => [t.kind, t.direction])).toEqual([["video", "recvonly"], ["audio", "recvonly"]]);
    for (const t of pc.transceivers) {
      expect(t.receiver.jitterBufferTarget).toBe(0);
      expect(t.receiver.playoutDelayHint).toBe(0);
    }
    const [post] = r.calls();
    expect(post!.url).toBe("http://localhost:5180/camera/whep");
    expect(post!.init.method).toBe("POST");
    expect((post!.init.headers as Record<string, string>)["Content-Type"]).toBe("application/sdp");
    expect(post!.init.body).toBe(pc.localDescription!.sdp);
    expect(pc.remoteDescription).toEqual({ type: "answer", sdp: ANSWER });
    // Media is offered only once the link is up.
    expect(r.feed.state).toBe("connecting");
    expect(r.feed.video).toBeNull();

    pc.setState("connected");
    expect(r.feed.state).toBe("connected");
    expect(r.feed.video!.getVideoTracks()).toHaveLength(1);
    expect(r.feed.video!.getAudioTracks()).toHaveLength(0);
    expect(r.feed.audio!.getAudioTracks()).toHaveLength(1);
    expect(r.feed.error).toBe("");
    expect(r.feed.connections).toBe(1);
    expect(r.holds.created).toBe(1);
    expect(changes).toEqual(["connecting", "connected"]);
  });

  it("503 'not ready': shows the relay's sentence, retries after 2 s, then connects", async () => {
    const r = rig([notReady("The G100 has not sent a picture yet."), answer()]);
    r.feed.acquire("camera");
    await settle();
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toBe("The G100 has not sent a picture yet.");
    expect(r.feed.retryAt - Date.now()).toBe(2000);
    expect(FakePC.all[0]!.closed).toBe(true);

    await vi.advanceTimersByTimeAsync(1999);
    expect(FakePC.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakePC.all).toHaveLength(2);
    r.latest().setState("connected");
    expect(r.feed.state).toBe("connected");
    expect(r.feed.error).toBe("");
    expect(r.feed.peersCreated - r.feed.peersClosed).toBe(1);
  });

  it("a 503 without a sentence and other statuses get a plain description", async () => {
    const r = rig([new Response("busy", { status: 503 }), new Response("nope", { status: 404, statusText: "Not Found" })]);
    r.feed.acquire("microphone");
    await settle();
    expect(r.feed.error).toBe("the network camera is not ready yet");
    await vi.advanceTimersByTimeAsync(2000);
    expect(r.feed.error).toBe("the camera relay answered 404 Not Found");
  });

  it("an unreachable relay on this origin says so plainly", async () => {
    const r = rig([]);
    r.feed.acquire("camera");
    await settle();
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toBe("could not reach the camera relay at /camera/whep (is the launcher running?)");
  });

  it("backs off 2 s, 5 s, 10 s, then every 30 s, forever", async () => {
    const r = rig([]);
    r.feed.acquire("camera");
    await settle();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      const wait = r.feed.retryAt - Date.now();
      waits.push(wait);
      await vi.advanceTimersByTimeAsync(wait);
    }
    expect(waits).toEqual([2000, 5000, 10000, 30000, 30000, 30000]);
    expect(BACKOFF_MS).toEqual([2000, 5000, 10000, 30000]);
    expect(backoffDelay(99)).toBe(30000);
    // The seventh attempt has just been made (and failed at once, as the relay is still unreachable).
    expect(r.feed.peersCreated).toBe(7);
    expect(r.feed.peersClosed).toBe(7);
  });

  it("a failed connection is replaced: old peer, tracks and audio holder released, new connection after 2 s", async () => {
    const r = rig([answer(), answer()]);
    r.feed.acquire("camera");
    await settle();
    const first = r.latest();
    first.setState("connected");
    const oldTracks = [...r.feed.video!.getTracks(), ...r.feed.audio!.getTracks()] as unknown as FakeTrack[];

    first.setState("failed");
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toBe("the connection to the network camera failed");
    expect(first.closed).toBe(true);
    expect(oldTracks.every((t) => t.stopped)).toBe(true);
    expect(r.holds).toEqual({ created: 1, disposed: 1 });
    expect(r.feed.video).toBeNull();

    await vi.advanceTimersByTimeAsync(2000);
    r.latest().setState("connected");
    expect(r.feed.state).toBe("connected");
    expect(r.feed.connections).toBe(2);
    expect(r.holds).toEqual({ created: 2, disposed: 1 });
  });

  it("a closed connection or an ended track also reconnects", async () => {
    const r = rig([answer(), answer(), answer()]);
    r.feed.acquire("camera");
    await settle();
    r.latest().setState("connected");
    r.latest().setState("closed");
    expect(r.feed.error).toBe("the network camera closed the connection");
    await vi.advanceTimersByTimeAsync(2000);
    r.latest().setState("connected");
    (r.feed.video!.getVideoTracks()[0] as unknown as FakeTrack).fire("ended");
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toBe("the network camera's stream ended");
  });

  it("'disconnected' is given 5 s to come back before the connection is replaced", async () => {
    const r = rig([answer(), answer()]);
    r.feed.acquire("camera");
    await settle();
    const pc = r.latest();
    pc.setState("connected");
    pc.setState("disconnected");
    await vi.advanceTimersByTimeAsync(4000);
    pc.setState("connected");
    await vi.advanceTimersByTimeAsync(10000);
    expect(r.feed.state).toBe("connected");
    pc.setState("disconnected");
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toMatch(/interrupted/);
  });

  it("an answer that never connects times out after 15 s", async () => {
    const r = rig([answer()]);
    r.feed.acquire("camera");
    await settle();
    await vi.advanceTimersByTimeAsync(15000);
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toMatch(/within 15 s/);
  });

  it("reconnect(reason) from a user (a stalled camera) drops the link and shows the reason", async () => {
    const r = rig([answer(), answer()]);
    r.feed.acquire("camera");
    await settle();
    r.latest().setState("connected");
    r.feed.reconnect("the network camera stopped sending pictures for 5 s");
    expect(r.feed.state).toBe("retrying");
    expect(r.feed.error).toBe("the network camera stopped sending pictures for 5 s");
    // Ignored while already waiting.
    r.feed.reconnect("again");
    expect(r.feed.error).toBe("the network camera stopped sending pictures for 5 s");
  });

  it("a connection that stayed up 10 s starts the back-off over; one that drops sooner keeps climbing", async () => {
    const r = rig([answer(), answer(), answer(), answer()]);
    r.feed.acquire("camera");
    await settle();
    r.latest().setState("connected");
    r.latest().setState("failed");
    await vi.advanceTimersByTimeAsync(2000);
    r.latest().setState("connected");
    r.latest().setState("failed"); // up for 0 s: next wait 5 s
    expect(r.feed.retryAt - Date.now()).toBe(5000);
    await vi.advanceTimersByTimeAsync(5000);
    r.latest().setState("connected");
    await vi.advanceTimersByTimeAsync(9999);
    r.latest().setState("failed"); // up for just under 10 s: next wait 10 s
    expect(r.feed.retryAt - Date.now()).toBe(10000);
    await vi.advanceTimersByTimeAsync(10000);
    r.latest().setState("connected");
    await vi.advanceTimersByTimeAsync(10000);
    r.latest().setState("failed"); // up for 10 s: back to 2 s
    expect(r.feed.retryAt - Date.now()).toBe(2000);
  });

  it("is shared: one user releasing keeps it open, the last one closes it and DELETEs the session", async () => {
    const r = rig([answer("/camera/whep/session/abc")]);
    r.feed.acquire("camera");
    r.feed.acquire("microphone");
    await settle();
    r.latest().setState("connected");
    expect(FakePC.all).toHaveLength(1);
    r.feed.release("camera");
    expect(r.feed.state).toBe("connected");
    r.feed.release("microphone");
    await settle();
    expect(r.feed.state).toBe("idle");
    expect(r.latest().closed).toBe(true);
    const del = r.calls().find((c) => c.init.method === "DELETE");
    expect(del?.url).toBe("http://localhost:5180/camera/whep/session/abc");
    expect(r.holds).toEqual({ created: 1, disposed: 1 });
  });

  it("close() sends DELETE to an absolute Location too, and resolves once it is answered", async () => {
    const r = rig([answer("http://127.0.0.1:28889/test/whep/9f2c")]);
    r.feed.acquire("camera");
    await settle();
    r.latest().setState("connected");
    await r.feed.close();
    expect(r.calls().filter((c) => c.init.method === "DELETE").map((c) => c.url)).toEqual(["http://127.0.0.1:28889/test/whep/9f2c"]);
    expect(r.feed.state).toBe("idle");
  });

  it("no Location header: closing sends no DELETE", async () => {
    const r = rig([answer()]);
    r.feed.acquire("camera");
    await settle();
    r.latest().setState("connected");
    await r.feed.close();
    expect(r.calls().filter((c) => c.init.method === "DELETE")).toHaveLength(0);
  });

  it("closed while the answer is on its way: the late session is DELETEd and nothing is kept", async () => {
    let release: (r: Response) => void = () => {};
    const r = rig([() => new Promise<Response>((res) => (release = res))]);
    r.feed.acquire("camera");
    await settle();
    const closing = r.feed.close();
    release(answer("/camera/whep/session/late"));
    await closing;
    await settle();
    expect(r.feed.state).toBe("idle");
    expect(r.latest().closed).toBe(true);
    expect(r.calls().filter((c) => c.init.method === "DELETE").map((c) => c.url)).toEqual(["http://localhost:5180/camera/whep/session/late"]);
    expect(r.holds.created).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("an answer with no picture and no sound is a failure; one with sound only still connects", async () => {
    FakePC.answerDirections = { video: "inactive", audio: "inactive" };
    const r = rig([answer(), answer()]);
    r.feed.acquire("camera");
    await settle();
    expect(r.feed.error).toBe("the camera relay answered without a picture or sound");
    FakePC.answerDirections = { video: "inactive", audio: "recvonly" };
    await vi.advanceTimersByTimeAsync(2000);
    r.latest().setState("connected");
    expect(r.feed.state).toBe("connected");
    expect(r.feed.video).toBeNull();
    expect(r.feed.audio).not.toBeNull();
  });

  it("leaks nothing over many failures and a final close: peers, audio holders and timers", async () => {
    const responses: Response[] = [];
    for (let i = 0; i < 8; i++) responses.push(i % 2 ? notReady() : answer(`/camera/whep/s/${i}`));
    const r = rig(responses);
    r.feed.acquire("camera");
    r.feed.acquire("microphone");
    for (let i = 0; i < 8; i++) {
      await settle();
      if (i % 2 === 0) {
        r.latest().setState("connected");
        r.latest().setState("failed");
      }
      await vi.advanceTimersByTimeAsync(r.feed.retryAt - Date.now());
    }
    await r.feed.close();
    expect(r.feed.state).toBe("idle");
    expect(r.feed.peersCreated).toBe(r.feed.peersClosed);
    expect(FakePC.all.every((p) => p.closed)).toBe(true);
    expect(r.holds.created).toBe(r.holds.disposed);
    expect(vi.getTimerCount()).toBe(0);
    // Every session the relay created was DELETEd.
    const deletes = r.calls().filter((c) => c.init.method === "DELETE").map((c) => c.url);
    expect(deletes).toEqual([0, 2, 4, 6].map((i) => `http://localhost:5180/camera/whep/s/${i}`));
  });
});
