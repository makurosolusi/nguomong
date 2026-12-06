// Bun Worker entry: loads the model once, warms up, then serves synth messages.
import { loadModel, synthChunk, type Model } from "./model";
import type { WorkerIn, WorkerOut } from "./types";

declare const self: Worker;

const WARMUP = { text: "Warm up.", voice: "M1", lang: "en", steps: 2, speed: 1, seed: 1 } as const;
let model: Model | undefined;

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
  try {
    if (!model) throw new Error("worker not initialised");
    const pcm = await synthChunk(model, msg.req);
    send({ type: "done", id: msg.id, pcm }, [pcm.buffer]);
  } catch (err) {
    send({ type: "fail", id: msg.id, message: errMsg(err) });
  }
};
