/**
 * Microphone track -> AudioContext -> AudioWorklet (level statistics, optional sample capture).
 * The worklet's output goes through a zero-gain node to the destination only so the browser
 * keeps the graph running; nothing is audible and nothing is recorded.
 */

import { WORKLET_PROCESSOR_NAME, workletModuleUrl, type HopMessage } from "./worklet";

export class AudioInput {
  private ctx: AudioContext | undefined;
  private node: AudioWorkletNode | undefined;
  private src: MediaStreamAudioSourceNode | undefined;
  private mute: GainNode | undefined;

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 0;
  }

  /** "running", "suspended" (autoplay policy: needs a click), "closed", or "none". */
  get contextState(): string {
    return this.ctx?.state ?? "none";
  }

  async start(track: MediaStreamTrack, opts: { hop: number; capture: boolean }, onHop: (m: HopMessage) => void): Promise<void> {
    this.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    const url = workletModuleUrl();
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (this.ctx !== ctx) return; // stopped meanwhile
    const src = ctx.createMediaStreamSource(new MediaStream([track]));
    const node = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: { hop: opts.hop, capture: opts.capture },
    });
    const mute = ctx.createGain();
    mute.gain.value = 0;
    node.port.onmessage = (e: MessageEvent<HopMessage>) => {
      if (e.data && e.data.type === "hop") onHop(e.data);
    };
    src.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    this.src = src;
    this.node = node;
    this.mute = mute;
    try {
      await ctx.resume();
    } catch {
      // Stays suspended until a user gesture; the pipeline reports it as stalled.
    }
  }

  /** Ask the browser to resume a suspended context (call from a click if needed). */
  resume(): void {
    void this.ctx?.resume().catch(() => undefined);
  }

  setCapture(on: boolean): void {
    this.node?.port.postMessage({ type: "capture", on });
  }

  stop(): void {
    if (this.node) this.node.port.onmessage = null;
    this.src?.disconnect();
    this.node?.disconnect();
    this.mute?.disconnect();
    void this.ctx?.close().catch(() => undefined);
    this.src = undefined;
    this.node = undefined;
    this.mute = undefined;
    this.ctx = undefined;
  }
}
