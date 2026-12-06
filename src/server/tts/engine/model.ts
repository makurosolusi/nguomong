// Port of supertonic nodejs/helper.js (UnicodeProcessor, TextToSpeech._infer) with flat Float32Arrays.
// Runs inside the engine worker only.
import fs from "node:fs";
import path from "node:path";
import type * as OrtNs from "onnxruntime-node";
import { LANGS, VOICES, type SynthRequest } from "./types";

type Ort = typeof OrtNs;

/** Single place that resolves onnxruntime; swap for the P1-01 runtime loader here. */
export async function getOrt(): Promise<Ort> {
  return await import("onnxruntime-node");
}

interface ModelConfig {
  ae: { sample_rate: number; base_chunk_size: number };
  ttl: { chunk_compress_factor: number; latent_dim: number };
}
interface Style { ttl: OrtNs.Tensor; dp: OrtNs.Tensor }

export interface Model {
  ort: Ort;
  cfg: ModelConfig;
  indexer: number[];
  dp: OrtNs.InferenceSession;
  te: OrtNs.InferenceSession;
  ve: OrtNs.InferenceSession;
  voc: OrtNs.InferenceSession;
  styles: Map<string, Style>;
  sampleRate: number;
}

const EMOJI = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;
const CHAR_MAP: Record<string, string> = { "–": "-", "‑": "-", "—": "-", "_": " ", "“": '"', "”": '"', "‘": "'", "’": "'", "´": "'", "`": "'", "[": " ", "]": " ", "|": " ", "/": " ", "#": " ", "→": " ", "←": " " };
const EXPR_MAP: Record<string, string> = { "@": " at ", "e.g.,": "for example, ", "i.e.,": "that is, " };

/** Upstream text preprocessing; wraps the text in language tags. */
export function preprocess(text: string, lang: string): string {
  if (!LANGS.includes(lang)) throw new RangeError(`lang is not supported: got ${lang}`);
  text = text.normalize("NFKD").replace(EMOJI, "");
  for (const [k, v] of Object.entries(CHAR_MAP)) text = text.replaceAll(k, v);
  text = text.replace(/[♥☆♡©\\]/g, "");
  for (const [k, v] of Object.entries(EXPR_MAP)) text = text.replaceAll(k, v);
  text = text.replace(/ ([,.!?;:'])/g, "$1");
  for (const q of ['""', "''", "``"]) while (text.includes(q)) text = text.replace(q, q[0]!);
  text = text.replace(/\s+/g, " ").trim();
  if (!/[.!?;:,'")\]}…。」』】〉》›»]$/.test(text)) text += ".";
  return `<${lang}>${text}</${lang}>`;
}

/** Small seeded PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller standard normal from a uniform source. */
export function gaussian(rand: () => number): number {
  const u1 = Math.max(1e-10, rand());
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rand());
}

export async function loadModel(modelDir: string, threads: number): Promise<Model> {
  const ort = await getOrt();
  const onnxDir = path.join(modelDir, "onnx");
  const readJson = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));
  const cfg: ModelConfig = readJson(path.join(onnxDir, "tts.json"));
  const indexer: number[] = readJson(path.join(onnxDir, "unicode_indexer.json"));
  const mk = (n: string) => ort.InferenceSession.create(path.join(onnxDir, `${n}.onnx`), { intraOpNumThreads: threads });
  const [dp, te, ve, voc] = await Promise.all([mk("duration_predictor"), mk("text_encoder"), mk("vector_estimator"), mk("vocoder")]);
  const styles = new Map<string, Style>();
  for (const v of VOICES) {
    const j = readJson(path.join(modelDir, "voice_styles", `${v}.json`));
    const t = (s: { data: unknown[]; dims: number[] }) => new ort.Tensor("float32", Float32Array.from(s.data.flat(Infinity) as number[]), s.dims);
    styles.set(v, { ttl: t(j.style_ttl), dp: t(j.style_dp) });
  }
  return { ort, cfg, indexer, dp, te, ve, voc, styles, sampleRate: cfg.ae.sample_rate };
}

/** Thrown by synthChunk when `isCancelled` turned true at a checkpoint. */
export class SynthCancelled extends Error {
  override name = "SynthCancelled";
}

/**
 * One prepared chunk -> Float32 PCM at model.sampleRate. Batch size fixed to 1.
 * `isCancelled` is polled between every model run (each denoising step, and before the vocoder).
 */
export async function synthChunk(m: Model, req: SynthRequest, isCancelled: () => boolean = () => false): Promise<Float32Array> {
  const checkpoint = () => {
    if (isCancelled()) throw new SynthCancelled("synth cancelled");
  };
  const { ort } = m;
  const style = m.styles.get(req.voice);
  if (!style) throw new RangeError(`voice not loaded: ${req.voice}`);
  const ids = BigInt64Array.from(Array.from(preprocess(req.text, req.lang)), (ch) => BigInt(m.indexer[ch.charCodeAt(0)] ?? 0));
  const L = ids.length;
  const textIds = new ort.Tensor("int64", ids, [1, L]);
  const textMask = new ort.Tensor("float32", new Float32Array(L).fill(1), [1, 1, L]);

  const dpRes = await m.dp.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
  const dur = (dpRes.duration!.data as Float32Array)[0]! / req.speed;
  checkpoint();
  const teRes = await m.te.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });
  checkpoint();

  const chunk = m.cfg.ae.base_chunk_size * m.cfg.ttl.chunk_compress_factor;
  const D = m.cfg.ttl.latent_dim * m.cfg.ttl.chunk_compress_factor;
  const wavLen = Math.floor(dur * m.sampleRate);
  const T = Math.floor((dur * m.sampleRate + chunk - 1) / chunk);
  const validT = Math.floor((wavLen + chunk - 1) / chunk);
  const rand = req.seed === undefined ? Math.random : mulberry32(req.seed);
  const lat = new Float32Array(D * T);
  for (let d = 0; d < D; d++) for (let t = 0; t < T; t++) lat[d * T + t] = gaussian(rand) * (t < validT ? 1 : 0);
  const latMask = new Float32Array(T).fill(1, 0, validT);
  const latMaskT = new ort.Tensor("float32", latMask, [1, 1, T]);
  const totalStep = new ort.Tensor("float32", Float32Array.of(req.steps), [1]);

  for (let step = 0; step < req.steps; step++) {
    checkpoint();
    const r = await m.ve.run({
      noisy_latent: new ort.Tensor("float32", lat, [1, D, T]),
      text_emb: teRes.text_emb!, style_ttl: style.ttl, text_mask: textMask, latent_mask: latMaskT,
      total_step: totalStep, current_step: new ort.Tensor("float32", Float32Array.of(step), [1]),
    });
    lat.set(r.denoised_latent!.data as Float32Array);
  }
  checkpoint();
  const v = await m.voc.run({ latent: new ort.Tensor("float32", lat, [1, D, T]) });
  // Copy: the ORT-owned buffer cannot be transferred.
  return Float32Array.from(v.wav_tts!.data as Float32Array);
}
