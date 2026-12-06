import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

/** Optional flags `GET /api/meta` may expose under `auth`; absent means off (the server has no public Google/signup flag yet). */
const AuthMetaSchema = z.object({ auth: z.object({ google: z.boolean().optional(), signupDisabled: z.boolean().optional(), baseUrl: z.string().optional() }).optional() });

export interface AuthMeta {
  google: boolean;
  signupDisabled: boolean;
  /** Effective public base URL; the sign-in pages move to its origin before starting Google. */
  baseUrl?: string;
}

const OFF: AuthMeta = { google: false, signupDisabled: false };

/** Reads which sign-in options the server offers. Failure degrades to "email + password only". */
export async function fetchAuthMeta(): Promise<AuthMeta> {
  const res = await fetch("/api/meta", { credentials: "same-origin" });
  if (!res.ok) return OFF;
  const parsed = AuthMetaSchema.safeParse(await res.json());
  return parsed.success ? { google: parsed.data.auth?.google ?? false, signupDisabled: parsed.data.auth?.signupDisabled ?? false, baseUrl: parsed.data.auth?.baseUrl } : OFF;
}

export function useAuthMeta(): AuthMeta {
  const { data } = useQuery({ queryKey: ["auth-meta"], queryFn: fetchAuthMeta, staleTime: 5 * 60_000 });
  return data ?? OFF;
}
