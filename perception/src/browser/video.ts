/**
 * Turning the source into a playing <video>, and telling whether a new frame has arrived.
 * Frames are only ever read by MediaPipe from the video element; nothing is copied, stored or
 * sent anywhere.
 */

export interface VideoSource {
  video: HTMLVideoElement;
  /** True if we created the element (and must remove it on dispose). */
  owned: boolean;
}

/**
 * Use a given <video> as is, or wrap a MediaStream in a muted, inline, visually hidden video
 * attached to the page (some browsers stop delivering frames to detached or display:none videos).
 * The caller keeps ownership of the MediaStream and its tracks.
 */
export function videoFromSource(source: MediaStream | HTMLVideoElement): VideoSource {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return { video: source, owned: false };
  }
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = source as MediaStream;
  video.setAttribute("aria-hidden", "true");
  video.dataset.perceptionSource = "";
  Object.assign(video.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "2px",
    height: "2px",
    opacity: "0",
    pointerEvents: "none",
    zIndex: "-1",
  });
  document.body.appendChild(video);
  return { video, owned: true };
}

/** Resolve once the video has a decoded frame and known dimensions. */
export async function videoReady(video: HTMLVideoElement, timeoutMs = 15000): Promise<void> {
  if (video.paused) {
    try {
      await video.play();
    } catch {
      // Autoplay can be refused before a user gesture; frames may still arrive once the page
      // calls play() itself. We only wait for data below.
    }
  }
  if (video.readyState >= 2 && video.videoWidth > 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`video source produced no frames within ${timeoutMs} ms`));
    }, timeoutMs);
    const check = (): void => {
      if (video.readyState >= 2 && video.videoWidth > 0) {
        cleanup();
        resolve();
      }
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      video.removeEventListener("loadeddata", check);
      video.removeEventListener("resize", check);
      video.removeEventListener("playing", check);
    };
    video.addEventListener("loadeddata", check);
    video.addEventListener("resize", check);
    video.addEventListener("playing", check);
  });
}

/**
 * A number that changes whenever a new video frame is available. Prefers
 * requestVideoFrameCallback (exact, and stops when the camera stalls), then the decoded-frame
 * counter, then currentTime. Stall detection relies on this: inference only runs on new
 * frames, so a frozen camera stops pose results and the watchdog empties the scene.
 */
export class FrameClock {
  private rvfcFrames = 0;
  private rvfcHandle = 0;
  private active = false;

  constructor(private readonly video: HTMLVideoElement) {}

  start(): void {
    if (this.active) return;
    this.active = true;
    const v = this.video;
    if (typeof v.requestVideoFrameCallback === "function") {
      const onFrame = (): void => {
        if (!this.active) return;
        this.rvfcFrames++;
        this.rvfcHandle = v.requestVideoFrameCallback(onFrame);
      };
      this.rvfcHandle = v.requestVideoFrameCallback(onFrame);
    }
  }

  stop(): void {
    this.active = false;
    if (this.rvfcHandle && typeof this.video.cancelVideoFrameCallback === "function") {
      this.video.cancelVideoFrameCallback(this.rvfcHandle);
    }
    this.rvfcHandle = 0;
  }

  /**
   * Changes when a new frame is available. Sums both frame counters so that either one
   * advancing is enough (requestVideoFrameCallback may not fire for a video the browser does
   * not composite); falls back to currentTime only when neither counter works.
   */
  frameId(): number {
    const q = this.quality();
    const decoded = q ? q.totalVideoFrames : 0;
    if (this.rvfcFrames > 0 || decoded > 0) return this.rvfcFrames + decoded;
    return this.video.currentTime;
  }

  /** Frames decoded so far (for the source frame rate), or NaN if unknown. */
  totalFrames(): number {
    if (this.rvfcFrames > 0) return this.rvfcFrames;
    const q = this.quality();
    return q && q.totalVideoFrames > 0 ? q.totalVideoFrames : Number.NaN;
  }

  /** Frames the browser itself dropped (decode or compositing pressure), or NaN if unknown. */
  droppedFrames(): number {
    const q = this.quality();
    return q ? q.droppedVideoFrames : Number.NaN;
  }

  private quality(): VideoPlaybackQuality | undefined {
    return typeof this.video.getVideoPlaybackQuality === "function" ? this.video.getVideoPlaybackQuality() : undefined;
  }
}
