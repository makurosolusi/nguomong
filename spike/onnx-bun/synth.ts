// SPIKE: do not merge
// Port of supertonic nodejs/helper.js (UnicodeProcessor, TextToSpeech._infer, chunkText, writeWavFile)
// from https://github.com/supertone-oss-archive/supertonic (main). Same math, but flat Float32Arrays
// instead of nested JS arrays. Noise uses Math.random like upstream.
import fs from "fs";
import path from "path";
import * as ort from "onnxruntime-node";

export const MODEL_DIR = process.env.TTS_MODEL_DIR ?? `${process.env.HOME}/.wibu/tts/model`;
const AVAILABLE_LANGS = ["en","ko","ja","ar","bg","cs","da","de","el","es","et","fi","fr","hi","hr","hu","id","it","lt","lv","nl","pl","pt","ro","ru","sk","sl","sv","tr","uk","vi","na"];

function preprocess(text: string, lang: string): string {
  text = text.normalize("NFKD");
  text = text.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu, "");
  const rep: Record<string, string> = { "–":"-","‑":"-","—":"-","_":" ","“":'"',"”":'"',"‘":"'","’":"'","´":"'","`":"'","[":" ","]":" ","|":" ","/":" ","#":" ","→":" ","←":" " };
  for (const [k, v] of Object.entries(rep)) text = text.replaceAll(k, v);
  text = text.replace(/[♥☆♡©\\]/g, "");
  const expr: Record<string, string> = { "@":" at ", "e.g.,":"for example, ", "i.e.,":"that is, " };
  for (const [k, v] of Object.entries(expr)) text = text.replaceAll(k, v);
  text = text.replace(/ ,/g, ",").replace(/ \./g, ".").replace(/ !/g, "!").replace(/ \?/g, "?").replace(/ ;/g, ";").replace(/ :/g, ":").replace(/ '/g, "'");
  while (text.includes('""')) text = text.replace('""', '"');
  while (text.includes("''")) text = text.replace("''", "'");
  while (text.includes("``")) text = text.replace("``", "`");
  text = text.replace(/\s+/g, " ").trim();
  if (!/[.!?;:,'\"')\]}…。」』】〉》›»]$/.test(text)) text += ".";
  if (!AVAILABLE_LANGS.includes(lang)) throw new Error(`Invalid language: ${lang}`);
  return `<${lang}>` + text + `</${lang}>`;
}

export function chunkText(text: string, maxLen = 300): string[] {
  const chunks: string[] = [];
  for (let p of text.trim().split(/\n\s*\n+/).filter((x) => x.trim())) {
    p = p.trim();
    const sentences = p.split(/(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/);
    let cur = "";
    for (const s of sentences) {
      if (cur.length + s.length + 1 <= maxLen) cur += (cur ? " " : "") + s;
      else { if (cur) chunks.push(cur.trim()); cur = s; }
    }
    if (cur) chunks.push(cur.trim());
  }
  return chunks;
}

export type Tts = Awaited<ReturnType<typeof loadTts>>;

export async function loadTts(intraOpNumThreads?: number) {
  const onnxDir = path.join(MODEL_DIR, "onnx");
  const cfg = JSON.parse(fs.readFileSync(path.join(onnxDir, "tts.json"), "utf8"));
  const indexer: number[] = JSON.parse(fs.readFileSync(path.join(onnxDir, "unicode_indexer.json"), "utf8"));
  const opts: ort.InferenceSession.SessionOptions = intraOpNumThreads ? { intraOpNumThreads } : {};
  const mk = (n: string) => ort.InferenceSession.create(path.join(onnxDir, n + ".onnx"), opts);
  const [dp, te, ve, voc] = await Promise.all([mk("duration_predictor"), mk("text_encoder"), mk("vector_estimator"), mk("vocoder")]);
  return { cfg, indexer, dp, te, ve, voc, sampleRate: cfg.ae.sample_rate as number };
}

export function loadVoice(name: string) {
  const j = JSON.parse(fs.readFileSync(path.join(MODEL_DIR, "voice_styles", name + ".json"), "utf8"));
  const t = (s: any) => new ort.Tensor("float32", Float32Array.from(s.data.flat(Infinity)), s.dims);
  return { ttl: t(j.style_ttl), dp: t(j.style_dp) };
}

function gauss(): number {
  const u1 = Math.max(1e-10, Math.random()), u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** One chunk -> Float32 PCM. Batch size fixed to 1. */
export async function synthChunk(tts: Tts, text: string, lang: string, style: ReturnType<typeof loadVoice>, steps: number, speed = 1.0) {
  const s = preprocess(text, lang);
  const ids = BigInt64Array.from(Array.from(s), (ch) => BigInt(tts.indexer[ch.charCodeAt(0)]));
  const L = ids.length;
  const textIds = new ort.Tensor("int64", ids, [1, L]);
  const textMask = new ort.Tensor("float32", new Float32Array(L).fill(1), [1, 1, L]);

  const dpRes = await tts.dp.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
  const dur = (dpRes.duration.data as Float32Array)[0] / speed;
  const teRes = await tts.te.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });

  const { base_chunk_size: bcs } = tts.cfg.ae;
  const { chunk_compress_factor: ccf, latent_dim } = tts.cfg.ttl;
  const wavLen = Math.floor(dur * tts.sampleRate);
  const chunk = bcs * ccf;
  const T = Math.floor((dur * tts.sampleRate + chunk - 1) / chunk);
  const D = latent_dim * ccf;
  const validT = Math.floor((wavLen + chunk - 1) / chunk);
  const lat = new Float32Array(D * T);
  for (let d = 0; d < D; d++) for (let t = 0; t < T; t++) lat[d * T + t] = gauss() * (t < validT ? 1 : 0);
  const latMask = new Float32Array(T);
  for (let t = 0; t < validT; t++) latMask[t] = 1;
  const latMaskT = new ort.Tensor("float32", latMask, [1, 1, T]);
  const totalStep = new ort.Tensor("float32", Float32Array.of(steps), [1]);

  for (let step = 0; step < steps; step++) {
    const r = await tts.ve.run({
      noisy_latent: new ort.Tensor("float32", lat, [1, D, T]),
      text_emb: teRes.text_emb, style_ttl: style.ttl, text_mask: textMask, latent_mask: latMaskT,
      total_step: totalStep, current_step: new ort.Tensor("float32", Float32Array.of(step), [1]),
    });
    lat.set(r.denoised_latent.data as Float32Array);
  }
  const v = await tts.voc.run({ latent: new ort.Tensor("float32", lat, [1, D, T]) });
  return v.wav_tts.data as Float32Array;
}

export function wavBuffer(pcm: Float32Array, sampleRate: number): Buffer {
  const dataSize = pcm.length * 2;
  const b = Buffer.alloc(44 + dataSize);
  b.write("RIFF", 0); b.writeUInt32LE(36 + dataSize, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.floor(Math.max(-1, Math.min(1, pcm[i])) * 32767), 44 + i * 2);
  return b;
}
