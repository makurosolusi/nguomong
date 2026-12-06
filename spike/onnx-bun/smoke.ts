// SPIKE: do not merge — minimal load+synth smoke for compiled-binary test
import { loadTts, loadVoice, synthChunk } from "./synth";
const tts = await loadTts(2);
const pcm = await synthChunk(tts, "Halo dunia.", "id", loadVoice("M1"), 4);
console.log("OK samples", pcm.length);
