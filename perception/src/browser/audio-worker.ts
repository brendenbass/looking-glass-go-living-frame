/**
 * Module Worker that runs the YAMNet classifier off the main thread. MediaPipe's loader
 * supports workers (it falls back from importScripts to a dynamic import in module workers,
 * and the ES-module WASM loader sets globalThis.ModuleFactory). It receives short windows of
 * samples, returns category scores, and keeps nothing.
 */

import { loadAudioClassifier, type ClassifierInit, type LoadedClassifier } from "./mp-audio";
import type { WorkerRequest, WorkerResponse } from "./classifier";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(m: WorkerResponse): void;
};

let clf: LoadedClassifier | undefined;

scope.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === "init") {
    const init: ClassifierInit = { ...msg.init, useModule: true };
    loadAudioClassifier(init).then(
      (c) => {
        clf = c;
        scope.postMessage({ type: "ready", modelBytes: c.modelBytes });
      },
      (err: unknown) => scope.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) }),
    );
  } else if (msg.type === "classify") {
    if (!clf) {
      scope.postMessage({ type: "result", id: msg.id, error: "not ready" });
      return;
    }
    try {
      const out = clf.classify(msg.samples, msg.sampleRate);
      scope.postMessage({ type: "result", id: msg.id, categories: out.categories, ms: out.ms });
    } catch (err) {
      scope.postMessage({ type: "result", id: msg.id, error: err instanceof Error ? err.message : String(err) });
    }
  } else if (msg.type === "close") {
    clf?.close();
    clf = undefined;
  }
};
