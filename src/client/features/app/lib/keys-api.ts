import { z } from "zod";
import { UsagePageSchema, type UsagePage } from "./usage.logic";

const KEYS_BASE = "/api/auth/api-key";
const USAGE_URL = "/api/me/usage";
export const SECONDS_PER_DAY = 86_400;
/** Expiry presets offered by the create dialog, in days (`null` = never). better-auth caps expiry at 365 days by default. */
export const EXPIRY_DAYS = [null, 30, 90, 365] as const;
export type ExpiryDays = (typeof EXPIRY_DAYS)[number];

const date = z.union([z.string(), z.number()]).nullable().optional();

/** A key as listed by better-auth's api-key plugin; the secret is never part of it. */
export const ApiKeySchema = z.object({
  id: z.string(),
  name: z.string().nullable().optional(),
  prefix: z.string().nullable().optional(),
  start: z.string().nullable().optional(),
  enabled: z.boolean().optional(),
  createdAt: date,
  expiresAt: date,
  lastRequest: date,
  rateLimitEnabled: z.boolean().nullable().optional(),
  rateLimitTimeWindow: z.number().nullable().optional(),
  rateLimitMax: z.number().nullable().optional(),
  requestCount: z.number().nullable().optional(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

const KeyListSchema = z.object({ apiKeys: z.array(ApiKeySchema), total: z.number().optional() });
const CreatedKeySchema = ApiKeySchema.extend({ key: z.string() });

/** A failed call: names the operation and carries the server's message when it sent one. */
export class AppApiError extends Error {
  constructor(operation: string, readonly status: number, detail: string | null) {
    super(detail ? `${operation} failed (${status}): ${detail}` : `${operation} failed (${status})`);
    this.name = "AppApiError";
  }
}

async function call(operation: string, url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    const message = z.object({ message: z.string() }).safeParse(body);
    throw new AppApiError(operation, res.status, message.success ? message.data.message : null);
  }
  return res.json();
}

const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** Every key of the signed-in user (the plugin lists them in one response). */
export async function listKeys(): Promise<ApiKey[]> {
  return KeyListSchema.parse(await call("List API keys", KEYS_BASE + "/list")).apiKeys;
}

/** Creates a key; the returned `key` is the only time the plaintext is available. */
export async function createKey(name: string, expiryDays: ExpiryDays): Promise<ApiKey & { key: string }> {
  const body = { name, ...(expiryDays === null ? {} : { expiresIn: expiryDays * SECONDS_PER_DAY }) };
  return CreatedKeySchema.parse(await call("Create API key", KEYS_BASE + "/create", post(body)));
}

export async function deleteKey(keyId: string): Promise<void> {
  await call("Delete API key", KEYS_BASE + "/delete", post({ keyId }));
}

export async function fetchUsage(range: string, limit: number, offset: number): Promise<UsagePage> {
  const q = new URLSearchParams({ range, limit: String(limit), offset: String(offset) });
  return UsagePageSchema.parse(await call("Load usage", `${USAGE_URL}?${q}`));
}

/** Epoch ms from the plugin's date (ISO string or number); null when absent or unparsable. */
export function toMs(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const ms = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}
