// Bun Worker entry: loads the model once, warms up, then serves synth messages.
import { loadModel, SynthCancelled, synthChunk, type Model } from "./model";
import type { WorkerIn, WorkerOut } from "./types";

declare const self: Worker;

const WARMUP = { text: "Warm up.", voice: "M1", lang: "en", steps: 2, speed: 1, seed: 1 } as const;
let model: Model | undefined;
/** Id of the job being synthesized, and whether the main thread asked to drop it. */
let runningId: number | undefined;
let cancelRequested = false;

function send(msg: WorkerOut, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  if (msg.type === "init") {
    try {
      model = await loadModel(msg.modelDir, msg.threads);
      await synthChunk(model, WARMUP);
      send({ type: "ready", sampleRate: model.sampleRate });
    } catch (err) {
      send({ type: "initError", message: errMsg(err) });
    }
    return;
  }
  if (msg.type === "cancel") {
    // Handled while a synth is awaiting ORT: the event loop is free between model runs.
    if (msg.id === runningId) cancelRequested = true;
    return;
  }
  runningId = msg.id;
  cancelRequested = false;
  try {
    if (!model) throw new Error("worker not initialised");
    const pcm = await synthChunk(model, msg.req, () => cancelRequested);
    send({ type: "done", id: msg.id, pcm }, [pcm.buffer]);
  } catch (err) {
    send(err instanceof SynthCancelled ? { type: "cancelled", id: msg.id } : { type: "fail", id: msg.id, message: errMsg(err) });
  } finally {
    runningId = undefined;
  }
};
