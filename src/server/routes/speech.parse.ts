import { AUDIO_FORMATS, MODEL_STEPS, SpeechRequestSchema, type SpeechFormat } from "../../shared/tts.schema";
import { ApiError } from "../http/errors";
import { LANGS, VOICES, type VoiceId } from "../tts/engine";
import type { SpeakRequest } from "../tts/service";
import type { ApiConfig } from "./context";

export const MAX_BODY_BYTES = 64 * 1024;

export interface ParsedSpeech {
  request: SpeakRequest;
  sse: boolean;
}

/** Voice id (any case) or an alias from the config table. Null when unknown. */
export function resolveVoice(name: string, aliases: Record<string, string>): VoiceId | null {
  const direct = VOICES.find((v) => v.toLowerCase() === name.toLowerCase());
  if (direct) return direct;
  const mapped = aliases[name.toLowerCase()] ?? aliases[name];
  return VOICES.find((v) => v === mapped) ?? null;
}

/** Reads and validates the JSON body. Every failure is an ApiError 400 naming the offending field. */
export async function readSpeechBody(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) throw new ApiError(413, "invalid_request_error", "request_too_large", `Request body must be at most ${MAX_BODY_BYTES} bytes.`);
  try {
    return await req.json();
  } catch {
    throw ApiError.invalid("Request body must be valid JSON.", null);
  }
}

export function parseSpeech(body: unknown, config: ApiConfig): ParsedSpeech {
  const r = SpeechRequestSchema.safeParse(body);
  if (!r.success) {
    const issue = r.error.issues[0];
    const param = issue?.path[0] !== undefined ? String(issue.path[0]) : null;
    throw ApiError.invalid(param ? `'${param}': ${issue?.message}` : (issue?.message ?? "Invalid request."), param);
  }
  const b = r.data;

  const format = b.response_format ?? "wav";
  if (!(AUDIO_FORMATS as readonly string[]).includes(format)) {
    throw ApiError.invalid(`response_format '${format}' is not supported. Use one of: ${AUDIO_FORMATS.join(", ")}.`, "response_format", "unsupported_format");
  }
  const voice = resolveVoice(b.voice, config.ttsVoiceAliases);
  if (!voice) throw ApiError.invalid(`voice '${b.voice}' is not available. Use one of ${VOICES.join(", ")} or a configured alias.`, "voice");
  const lang = b.lang ?? config.defaultTtsLang;
  if (!LANGS.includes(lang)) throw ApiError.invalid(`lang '${lang}' is not supported.`, "lang");

  return {
    sse: b.stream_format === "sse",
    request: {
      input: b.input, voice, lang,
      steps: b.steps ?? MODEL_STEPS[b.model] ?? config.ttsDefaultSteps,
      speed: b.speed ?? 1,
      seed: b.seed,
      normalize: b.normalize ?? "full",
      format: format as SpeechFormat,
    },
  };
}
