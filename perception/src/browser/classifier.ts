/**
 * Runs the sound classifier in a module Worker when possible, otherwise on the main thread.
 * The Worker receives a copy of each ~1 s window, transferred (not shared), and returns only
 * category names and scores.
 */

import type { ClassifierInit, ClassifyOutput } from "./mp-audio";

export type WorkerRequest =
  | { type: "init"; init: Omit<ClassifierInit, "useModule"> }
  | { type: "classify"; id: number; samples: Float32Array; sampleRate: number }
  | { type: "close" };

export type WorkerResponse =
  | { type: "ready"; modelBytes: number }
  | { type: "error"; message: string }
  | { type: "result"; id: number; categories?: ClassifyOutput["categories"]; ms?: number; error?: string };

export interface ClassifierHost {
  readonly where: "worker" | "main";
  readonly modelBytes: number;
  classify(samples: Float32Array, sampleRate: number): Promise<ClassifyOutput>;
  close(): void;
}

async function workerHost(init: Omit<ClassifierInit, "useModule">, timeoutMs: number): Promise<ClassifierHost> {
  const worker = new Worker(new URL("./audio-worker.ts", import.meta.url), { type: "module", name: "living-frame-audio" });
  const waiting = new Map<number, { resolve: (o: ClassifyOutput) => void; reject: (e: Error) => void }>();
  let nextId = 1;
  const modelBytes = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("classifier worker did not start in time")), timeoutMs);
    worker.onerror = (e) => {
      clearTimeout(timer);
      reject(new Error(`classifier worker failed: ${e.message || "error"}`));
    };
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data;
      if (m.type === "ready") {
        clearTimeout(timer);
        resolve(m.modelBytes);
      } else if (m.type === "error") {
        clearTimeout(timer);
        reject(new Error(m.message));
      }
    };
    worker.postMessage({ type: "init", init } satisfies WorkerRequest);
  }).catch((err: unknown) => {
    worker.terminate();
    throw err;
  });
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const m = e.data;
    if (m.type !== "result") return;
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error || !m.categories) w.reject(new Error(m.error ?? "no result"));
    else w.resolve({ categories: m.categories, ms: m.ms ?? 0 });
  };
  worker.onerror = (e) => {
    for (const w of waiting.values()) w.reject(new Error(`classifier worker failed: ${e.message || "error"}`));
    waiting.clear();
  };
  return {
    where: "worker",
    modelBytes,
    classify(samples, sampleRate) {
      const id = nextId++;
      return new Promise<ClassifyOutput>((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker.postMessage({ type: "classify", id, samples, sampleRate } satisfies WorkerRequest, [samples.buffer]);
      });
    },
    close() {
      worker.postMessage({ type: "close" } satisfies WorkerRequest);
      worker.terminate();
      for (const w of waiting.values()) w.reject(new Error("closed"));
      waiting.clear();
    },
  };
}

async function mainThreadHost(init: Omit<ClassifierInit, "useModule">): Promise<ClassifierHost> {
  const { loadAudioClassifier } = await import("./mp-audio");
  const clf = await loadAudioClassifier({ ...init, useModule: false });
  return {
    where: "main",
    modelBytes: clf.modelBytes,
    classify: async (samples, sampleRate) => clf.classify(samples, sampleRate),
    close: () => clf.close(),
  };
}

/** Start the classifier: in a Worker if `preferWorker` and it starts, else on the main thread. */
export async function createClassifierHost(
  init: Omit<ClassifierInit, "useModule">,
  preferWorker: boolean,
  timeoutMs = 30000,
): Promise<ClassifierHost> {
  if (preferWorker && typeof Worker !== "undefined") {
    try {
      return await workerHost(init, timeoutMs);
    } catch (err) {
      console.warn("[perception] sound classifier worker unavailable, using the main thread:", err);
    }
  }
  return mainThreadHost(init);
}
