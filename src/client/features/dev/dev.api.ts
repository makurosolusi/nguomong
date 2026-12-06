import { ReadySchema, type ReadyView } from "../../../shared/ops.schema";

/** A failed /api/dev call: `message` is the server's human text, `code` its machine code. */
export class DevApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "DevApiError";
  }
}

interface ErrorBody {
  error?: { message?: string; code?: string };
}

const safeJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null; // a non-JSON body (proxy error page) is reported through the status instead
  }
};

/** Calls a JSON endpoint with the session cookie; non-2xx becomes a DevApiError carrying the server message. */
export async function devRequest<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new DevApiError(`${method} ${path} could not reach the server: ${cause instanceof Error ? cause.message : String(cause)}`, 0);
  }
  const text = await res.text();
  const json: unknown = text ? safeJson(text) : null;
  if (!res.ok) {
    const e = (json as ErrorBody | null)?.error;
    throw new DevApiError(e?.message ?? `${method} ${path} failed with status ${res.status}`, res.status, e?.code);
  }
  return json as T;
}

/** GET /api/ready answers 503 with a full body while warming up, so any status is parsed. */
export async function fetchReady(signal?: AbortSignal): Promise<ReadyView> {
  const res = await fetch("/api/ready", { signal, credentials: "same-origin" });
  const parsed = ReadySchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new DevApiError(`GET /api/ready returned an unexpected shape (status ${res.status})`, res.status);
  return parsed.data;
}

/** `?a=1&b=2` from the defined, non-empty params; "" when there are none. */
export function queryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}
