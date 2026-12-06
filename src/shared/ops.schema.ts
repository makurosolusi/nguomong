import { z } from "zod";
import { AUDIO_FORMATS } from "./tts.schema";

/** Response shapes of the playground-facing endpoints (PLAN/phase-1-contracts.md, "HTTP contract"). */
const VoiceIdSchema = z.string().regex(/^[FM]\d$/);

export const MetaSchema = z.object({
  version: z.string(),
  engine: z.string(),
  voices: z.array(z.object({ id: VoiceIdSchema, gender: z.enum(["female", "male"]) })),
  langs: z.array(z.string()),
  defaults: z.object({
    voice: VoiceIdSchema,
    lang: z.string(),
    steps: z.number().int(),
    speed: z.number(),
    format: z.enum(AUDIO_FORMATS),
  }),
  limits: z.object({
    maxInput: z.number().int().positive(),
    steps: z.tuple([z.number().int(), z.number().int()]),
    speed: z.tuple([z.number(), z.number()]),
  }),
  aliases: z.record(z.string(), VoiceIdSchema),
  auth: z.object({ required: z.boolean(), google: z.boolean(), signupDisabled: z.boolean(), baseUrl: z.string().optional() }),
});
export type Meta = z.infer<typeof MetaSchema>;

/** `assets` in /api/ready and every /api/assets/events message. */
export const AssetsViewSchema = z.object({
  ready: z.boolean(),
  bytesDone: z.number(),
  bytesTotal: z.number(),
  bytesPerSec: z.number(),
  etaSec: z.number().nullable(),
  state: z.enum(["ready", "downloading", "missing", "error"]),
  error: z.string().optional(),
});
export type AssetsView = z.infer<typeof AssetsViewSchema>;

export const EngineViewSchema = z.object({
  state: z.enum(["idle", "loading", "ready", "error"]),
  workers: z.number(),
  warm: z.number(),
  queued: z.number(),
  active: z.number(),
  error: z.string().optional(),
});
export type EngineView = z.infer<typeof EngineViewSchema>;

export const ReadySchema = z.object({ ready: z.boolean(), assets: AssetsViewSchema, engine: EngineViewSchema });
export type ReadyView = z.infer<typeof ReadySchema>;

export const ApiErrorBodySchema = z.object({
  error: z.object({ message: z.string(), type: z.string(), param: z.string().nullable(), code: z.string() }),
});

/** `data:` payloads of POST /v1/audio/speech with `stream_format: "sse"`, discriminated by `type`. */
export const SpeechEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("nguomong.chunk"), index: z.number().int(), text: z.string(), start_ms: z.number(), duration_ms: z.number(),
    /** Span of the original input (UTF-16, end exclusive). */
    char_start: z.number().int().optional(), char_end: z.number().int().optional() }),
  z.object({ type: z.literal("speech.audio.delta"), audio: z.string() }),
  z.object({
    type: z.literal("speech.audio.done"),
    usage: z.object({ input_tokens: z.number(), output_tokens: z.number(), total_tokens: z.number() }),
  }),
]);
export type SpeechEvent = z.infer<typeof SpeechEventSchema>;
