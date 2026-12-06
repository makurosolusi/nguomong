import { SPEED_LIMITS, STEPS_LIMITS } from "../../../shared/tts.schema";

export const VOICES = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"] as const;
export type VoiceId = (typeof VOICES)[number];

/** Upstream AVAILABLE_LANGS (supertonic nodejs/helper.js). */
export const LANGS: readonly string[] = [
  "en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi", "fr", "hi", "hr", "hu",
  "id", "it", "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi", "na",
];

// Same limits the HTTP schema validates against (src/shared/tts.schema.ts), so the two cannot drift apart.
export const STEPS_RANGE = { min: STEPS_LIMITS[0], max: STEPS_LIMITS[1] } as const;
export const SPEED_RANGE = { min: SPEED_LIMITS[0], max: SPEED_LIMITS[1] } as const;

export interface SynthRequest {
  text: string;
  voice: VoiceId;
  lang: string;
  steps: number;
  speed: number;
  seed?: number;
}

export interface EngineOptions {
  modelDir: string;
  workers: number;
  threads: number;
  queueMax: number;
  timeoutMs: number;
  /** Delays before each respawn attempt of a crashed worker; once they are used up the slot stays dead. Default RESPAWN_BACKOFF_MS. */
  respawnBackoffMs?: number[];
  /** Diagnostics sink (worker crashes, respawn outcomes); full causes go here, not into API responses. */
  log?: (level: "warn" | "error", msg: string, fields?: Record<string, unknown>) => void;
  /** Creates a worker; tests inject a fake (default: the model worker). */
  makeWorker?: () => Worker;
}

/** Default respawn delays: quick first retry for a transient crash, then back off. */
export const RESPAWN_BACKOFF_MS = [500, 2000, 8000];

export class QueueFullError extends Error {
  override name = "QueueFullError";
}
/** No worker is running and none will be respawned. */
export class EngineUnavailableError extends Error {
  override name = "EngineUnavailableError";
}
export class EngineTimeoutError extends Error {
  override name = "EngineTimeoutError";
}

/** Main thread -> worker. */
export type WorkerIn =
  | { type: "init"; modelDir: string; threads: number }
  | { type: "synth"; id: number; req: SynthRequest }
  /** Asks the worker to drop job `id` at its next checkpoint (between denoising steps). */
  | { type: "cancel"; id: number };

/** Worker -> main thread. */
export type WorkerOut =
  | { type: "ready"; sampleRate: number }
  | { type: "initError"; message: string }
  | { type: "done"; id: number; pcm: Float32Array }
  | { type: "fail"; id: number; message: string }
  /** Job `id` stopped early on request; the worker is idle again. */
  | { type: "cancelled"; id: number };

/** Throws RangeError naming the offending field. */
export function validateRequest(req: SynthRequest): void {
  if (typeof req.text !== "string" || req.text.trim() === "") throw new RangeError("text must be a non-empty string");
  if (!(VOICES as readonly string[]).includes(req.voice)) throw new RangeError(`voice must be one of ${VOICES.join(",")}: got ${String(req.voice)}`);
  if (!LANGS.includes(req.lang)) throw new RangeError(`lang is not supported: got ${String(req.lang)}`);
  if (!Number.isInteger(req.steps) || req.steps < STEPS_RANGE.min || req.steps > STEPS_RANGE.max)
    throw new RangeError(`steps must be an integer in ${STEPS_RANGE.min}..${STEPS_RANGE.max}: got ${String(req.steps)}`);
  if (!(req.speed >= SPEED_RANGE.min && req.speed <= SPEED_RANGE.max))
    throw new RangeError(`speed must be in ${SPEED_RANGE.min}..${SPEED_RANGE.max}: got ${String(req.speed)}`);
  if (req.seed !== undefined && !Number.isFinite(req.seed)) throw new RangeError("seed must be a finite number");
}
