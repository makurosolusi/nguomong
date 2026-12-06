// SPIKE: do not merge
import { loadTts, loadVoice, synthChunk } from "./synth";
const tts = await loadTts(2);
const style = loadVoice("M1");
postMessage({ ready: true });
self.onmessage = async (e: MessageEvent) => {
  const t = performance.now();
  const pcm = await synthChunk(tts, e.data.text, "id", style, e.data.steps);
  postMessage({ ms: Math.round(performance.now() - t), n: pcm.length }, [pcm.buffer]);
};
