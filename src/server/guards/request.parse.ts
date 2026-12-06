import type { z } from "zod";
import { ApiError } from "../http/errors";

/** Validates the query string; a bad value is a 400 naming the first offending field. */
export function parseQuery<S extends z.ZodType>(req: Request, schema: S): z.output<S> {
  const r = schema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!r.success) throw ApiError.invalid(r.error.issues[0]?.message ?? "Invalid query.", r.error.issues[0]?.path.join(".") || null);
  return r.data;
}

/** Validates a JSON body; with `optional` an empty body counts as `{}`. */
export async function parseBody<S extends z.ZodType>(req: Request, schema: S, optional = false): Promise<z.output<S>> {
  const text = await req.text();
  let raw: unknown;
  try {
    raw = text.trim() === "" && optional ? {} : JSON.parse(text);
  } catch {
    throw ApiError.invalid("Request body must be valid JSON.");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw ApiError.invalid(r.error.issues[0]?.message ?? "Invalid body.", r.error.issues[0]?.path.join(".") || null);
  return r.data;
}
