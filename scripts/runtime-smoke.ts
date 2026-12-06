// Compiled-binary smoke: `bun build --compile scripts/runtime-smoke.ts`, run from an empty dir.
// Usage: runtime-smoke [modelDir] [runtimeDir]  (env TTS_MODEL_DIR / TTS_RUNTIME_DIR; defaults ~/.wibu/tts/model, dir of the binary)
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { loadOrt } from "../src/server/tts/runtime";

const modelDir = process.argv[2] ?? process.env.TTS_MODEL_DIR ?? join(homedir(), ".wibu", "tts", "model");
const runtimeDir = process.argv[3] ?? process.env.TTS_RUNTIME_DIR ?? dirname(process.execPath);

const ort = await loadOrt({ runtimeDir });
const session = await ort.InferenceSession.create(join(modelDir, "onnx", "duration_predictor.onnx"));
console.log("inputs:", session.inputNames.join(","));
console.log("OK");
