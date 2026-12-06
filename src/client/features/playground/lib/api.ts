import {
  ApiErrorBodySchema, AssetsViewSchema, MetaSchema, ReadySchema,
  type AssetsView, type EngineView, type Meta, type ReadyView,
} from "../../../../shared/ops.schema";
import { MODEL_ID, type Settings } from "./settings";

export type { AssetsView, EngineView, Meta, ReadyView };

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

/** GET /api/meta, or null when the body does not match the contract (callers fall back to defaults). */
export function parseMeta(json: unknown): Meta | null {
  const r = MetaSchema.safeParse(json);
  return r.success ? r.data : null;
}

/** GET /api/ready (200 or 503 share one body) and, for `assets`, every /api/assets/events message. */
export function parseReady(json: unknown): ReadyView | null {
  const r = ReadySchema.safeParse(json);
  return r.success ? r.data : null;
}

export function parseAssets(json: unknown): AssetsView | null {
  const r = AssetsViewSchema.safeParse(json);
  return r.success ? r.data : null;
}

async function toApiError(res: Response): Promise<ApiError> {
  let message = res.statusText || `HTTP ${res.status}`;
  let code: string | null = null;
  try {
    const body = ApiErrorBodySchema.safeParse(await res.json());
    if (body.success) ({ message, code } = body.data.error);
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
