import { AUDIO_FORMATS, MODEL_STEPS, SpeechRequestSchema, type SpeechFormat } from "../../shared/tts.schema";
import { ApiError } from "../http/errors";
import { LANGS, VOICES, type VoiceId } from "../tts/engine";
import type { SpeakRequest } from "../tts/service";
import type { ApiConfig } from "./context";

/** Largest accepted JSON body: 4096 chars of UTF-8 input plus the small option fields fit well inside. */
export const MAX_BODY_BYTES = 64 * 1024;
/** Hard cap Bun enforces on every request before any handler runs; above MAX_BODY_BYTES so speech gets the JSON 413 first. */
export const MAX_REQUEST_BODY_BYTES = MAX_BODY_BYTES * 4;

const tooLarge = () => new ApiError(413, "invalid_request_error", "request_too_large", `Request body must be at most ${MAX_BODY_BYTES} bytes.`);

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

/** Reads the JSON body, counting bytes as they arrive so a chunked body (no Content-Length) cannot exceed the cap. */
export async function readSpeechBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  const parts: Uint8Array[] = [];
  let total = 0;
  const reader = req.body?.getReader();
  try {
    for (let r = await reader?.read(); r && !r.done; r = await reader?.read()) {
      total += r.value.length;
      if (total > MAX_BODY_BYTES) throw tooLarge();
      parts.push(r.value);
    }
  } catch (err) {
    void reader?.cancel().catch(() => undefined);
    if (err instanceof ApiError) throw err;
    throw ApiError.invalid("Request body could not be read.", null);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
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
