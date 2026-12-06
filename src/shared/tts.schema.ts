import { z } from "zod";

export const MAX_INPUT_CHARS = 4096;
export const SPEED_LIMITS = [0.5, 2] as const;
export const STEPS_LIMITS = [1, 16] as const;
export const NATIVE_MODEL = "supertonic-3";
/** Accepted `model` values; the number is the default diffusion steps (undefined = server default). */
export const MODEL_STEPS: Record<string, number | undefined> = { [NATIVE_MODEL]: undefined, "tts-1": 8, "tts-1-hd": 12 };
export const AUDIO_FORMATS = ["wav", "pcm", "opus", "mp3"] as const;
export type SpeechFormat = (typeof AUDIO_FORMATS)[number];

/** Body of POST /v1/audio/speech (OpenAI fields plus the lang/steps/seed/normalize extensions). */
export const SpeechRequestSchema = z.object({
  model: z.string().refine((m) => m in MODEL_STEPS, { message: `model must be one of ${Object.keys(MODEL_STEPS).join(", ")}` }),
  input: z.string().min(1, "input must not be empty").max(MAX_INPUT_CHARS, `input must be at most ${MAX_INPUT_CHARS} characters`),
  voice: z.string().min(1),
  response_format: z.string().optional(),
  speed: z.number().min(SPEED_LIMITS[0]).max(SPEED_LIMITS[1]).optional(),
  stream_format: z.enum(["audio", "sse"]).optional(),
  lang: z.string().min(2).optional(),
  steps: z.number().int().min(STEPS_LIMITS[0]).max(STEPS_LIMITS[1]).optional(),
  seed: z.number().int().optional(),
  normalize: z.enum(["none", "basic", "full"]).optional(),
});
export type SpeechRequest = z.infer<typeof SpeechRequestSchema>;
