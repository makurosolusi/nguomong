import { FALLBACK_LANGS, MAX_INPUT_CHARS, MODEL_ID, type Settings } from "./settings";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly retryAfterSec: number | null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface Meta {
  authRequired: boolean;
  langs: string[];
  maxInputChars: number;
  version: string | null;
}

export interface AssetFileStatus {
  path: string;
  state: string;
  bytesDone: number;
  size: number;
}

export interface ReadyState {
  ready: boolean;
  files: AssetFileStatus[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Defensive parse of GET /api/meta; unknown or missing fields fall back to safe defaults. */
export function parseMeta(json: unknown): Meta {
  const r = isRecord(json) ? json : {};
  const auth = isRecord(r.auth) ? r.auth : {};
  const langs = Array.isArray(r.langs) ? r.langs.filter((l): l is string => typeof l === "string") : [];
  return {
    authRequired: auth.required === true,
    langs: langs.length > 0 ? langs : [...FALLBACK_LANGS],
    maxInputChars: num(isRecord(r.limits) ? r.limits.maxInputChars : undefined, MAX_INPUT_CHARS),
    version: str(r.version),
  };
}

/** Defensive parse of GET /api/ready (`files` at the top level or under `assets`). */
export function parseReady(json: unknown): ReadyState {
  const r = isRecord(json) ? json : {};
  const assets = isRecord(r.assets) ? r.assets : r;
  const files = Array.isArray(assets.files) ? assets.files.filter(isRecord) : [];
  return {
    ready: r.ready === true,
    files: files.map((f) => ({
      path: str(f.path) ?? "",
      state: str(f.state) ?? "missing",
      bytesDone: num(f.bytesDone),
      size: num(f.size),
    })),
  };
}

async function toApiError(res: Response): Promise<ApiError> {
  let message = res.statusText || `HTTP ${res.status}`;
  let code: string | null = null;
  try {
    const body: unknown = await res.json();
    const err = isRecord(body) && isRecord(body.error) ? body.error : null;
    if (err) {
      message = str(err.message) ?? message;
      code = str(err.code);
    }
  } catch {
    // Non-JSON error body (proxy page, empty 502): the status line is the best message we have.
  }
  const retry = Number(res.headers.get("retry-after"));
  return new ApiError(message, res.status, code, Number.isFinite(retry) && retry > 0 ? retry : null);
}

export async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal });
  if (!res.ok && res.status !== 503) throw await toApiError(res);
  return res.json();
}

export async function pullAssets(apiKey: string | null): Promise<void> {
  const res = await fetch("/api/assets/pull", { method: "POST", headers: authHeaders(apiKey) });
  if (!res.ok) throw await toApiError(res);
}

export function authHeaders(apiKey: string | null): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

export type SpeechMode = "sse" | "file";

export function speechPayload(text: string, s: Settings, mode: SpeechMode): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: MODEL_ID,
    voice: s.voice,
    input: text,
    speed: s.speed,
    lang: s.lang,
    steps: s.steps,
    normalize: s.normalize,
    response_format: mode === "sse" ? "pcm" : s.format,
  };
  if (s.seed !== null) body.seed = s.seed;
  if (mode === "sse") body.stream_format = "sse";
  return body;
}

/** POSTs /v1/audio/speech and throws ApiError for any non-2xx answer. */
export async function postSpeech(payload: Record<string, unknown>, apiKey: string | null, signal: AbortSignal): Promise<Response> {
  const res = await fetch("/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders(apiKey) },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) throw await toApiError(res);
  return res;
}
