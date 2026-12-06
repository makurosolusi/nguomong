import { z } from "zod";
import { ApiErrorBodySchema, AssetsViewSchema, type AssetsView } from "../../../../shared/ops.schema";
import {
  ClaimResultSchema,
  GoogleTestResultSchema,
  SetupStateSchema,
  SetupViewSchema,
  type WizardDraft,
} from "../../../../shared/setup.schema";

/** `/api/setup/*` as the wizard uses it. Server-side shapes live in shared/setup.schema.ts. */
export class SetupApiError extends Error {
  constructor(
    message: string,
    /** 0 when the request never got an answer (offline, server down). */
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "SetupApiError";
  }
}

export type SetupErrorKind = "invalid" | "rateLimited" | "alreadyClaimed" | "network" | "unknown";

export function errorKind(err: unknown): SetupErrorKind {
  if (!(err instanceof SetupApiError)) return "unknown";
  if (err.status === 0) return "network";
  if (err.status === 429) return "rateLimited";
  if (err.status === 409 || err.code === "already_claimed") return "alreadyClaimed";
  if (err.status === 400 || err.status === 401 || err.status === 403) return "invalid";
  return "unknown";
}

async function toError(method: string, url: string, res: Response): Promise<SetupApiError> {
  let message = res.statusText || `HTTP ${res.status}`;
  let code: string | null = null;
  try {
    const body = ApiErrorBodySchema.safeParse(await res.json());
    if (body.success) ({ message, code } = body.data.error);
  } catch {
    // Non-JSON error body: the status line is the best message available.
  }
  return new SetupApiError(`${method} ${url} failed: ${message}`, res.status, code);
}

async function call(method: string, url: string, body?: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    throw new SetupApiError(`${method} ${url} could not reach the server: ${cause instanceof Error ? cause.message : String(cause)}`, 0, null);
  }
  if (!res.ok) throw await toError(method, url, res);
  return res;
}

async function parsed<T>(res: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  const r = schema.safeParse(await res.json());
  if (!r.success) throw new SetupApiError(`${what} returned an unexpected shape: ${r.error.message}`, res.status, null);
  return r.data;
}

/** Everything the wizard needs from `GET /api/setup/state`; google and wizard are null until a claim cookie is held. */
export type SetupSnapshot = z.infer<typeof SetupStateSchema> & {
  claimSession: boolean;
  google: z.infer<typeof SetupViewSchema>["google"] | null;
  wizard: WizardDraft | null;
};

/** The setup state, or null when the instance is claimed (every setup route then answers 404). */
export async function fetchSetup(): Promise<SetupSnapshot | null> {
  try {
    const res = await call("GET", "/api/setup/state");
    const json: unknown = await res.json();
    const full = SetupViewSchema.safeParse(json);
    if (full.success) return full.data;
    const basic = SetupStateSchema.safeParse(json);
    if (!basic.success) throw new SetupApiError(`GET /api/setup/state returned an unexpected shape: ${basic.error.message}`, res.status, null);
    return { ...basic.data, claimSession: false, google: null, wizard: null };
  } catch (err) {
    if (err instanceof SetupApiError && err.status === 404) return null;
    throw err;
  }
}

export async function exchangeToken(token: string): Promise<void> {
  await call("POST", "/api/setup/token", { token });
}

export async function saveDraft(draft: WizardDraft): Promise<void> {
  await call("PUT", "/api/setup/wizard", draft);
}

export async function saveGoogle(creds: { clientId: string; clientSecret: string }): Promise<void> {
  await call("PUT", "/api/setup/wizard/google", creds);
}

export async function testGoogle() {
  return parsed(await call("POST", "/api/setup/google/test"), GoogleTestResultSchema, "POST /api/setup/google/test");
}

export async function claimWithPassword(input: { name: string; email: string; password: string }) {
  return parsed(await call("POST", "/api/setup/claim/password", input), ClaimResultSchema, "POST /api/setup/claim/password");
}

export async function pullAssets(): Promise<void> {
  await call("POST", "/api/setup/assets/pull");
}

export const ASSETS_EVENTS_URL = "/api/setup/assets/events";

/** One /api/setup/assets/events frame (same shape as /api/assets/events), or null when malformed. */
export function parseAssetsFrame(data: string): AssetsView | null {
  try {
    const r = AssetsViewSchema.safeParse(JSON.parse(data));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
