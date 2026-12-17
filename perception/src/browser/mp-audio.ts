/**
 * MediaPipe audio classifier (YAMNet), the only file that imports @mediapipe/tasks-audio.
 * Used inside the classifier Worker, and on the main thread as a fallback. It fetches the
 * model itself so its exact size is known; the audio passed to classify() is only read.
 */

import { AudioClassifier, FilesetResolver } from "@mediapipe/tasks-audio";

export interface ClassifierInit {
  wasmBase: string;
  modelUrl: string;
  /** Use the ES-module build of the WASM loader (needed in a module Worker). */
  useModule: boolean;
  /** Categories below this score are dropped before they leave the classifier. */
  scoreThreshold: number;
}

export interface ClassifyOutput {
  categories: Array<{ categoryName: string; score: number }>;
  /** Inference time, ms. */
  ms: number;
}

export interface LoadedClassifier {
  modelBytes: number;
  classify(samples: Float32Array, sampleRate: number): ClassifyOutput;
  close(): void;
}

export async function loadAudioClassifier(init: ClassifierInit): Promise<LoadedClassifier> {
  const res = await fetch(init.modelUrl);
  if (!res.ok) throw new Error(`model download failed: HTTP ${res.status}`);
  const model = new Uint8Array(await res.arrayBuffer());
  const fileset = await FilesetResolver.forAudioTasks(init.wasmBase, init.useModule);
  const clf = await AudioClassifier.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: model },
    scoreThreshold: init.scoreThreshold,
  });
  return {
    modelBytes: model.byteLength,
    classify(samples, sampleRate) {
      const t0 = performance.now();
      const results = clf.classify(samples, sampleRate);
      const ms = performance.now() - t0;
      // A window slightly longer than YAMNet's 0.975 s can come back as several chunks: keep
      // each class's best score.
      const best = new Map<string, number>();
      for (const r of results) {
        for (const head of r.classifications) {
          for (const c of head.categories) {
            const name = c.categoryName || c.displayName;
            if (c.score > (best.get(name) ?? 0)) best.set(name, c.score);
          }
        }
      }
      const categories = [...best].map(([categoryName, score]) => ({ categoryName, score }));
      categories.sort((a, b) => b.score - a.score);
      return { categories, ms };
    },
    close: () => clf.close(),
  };
}
