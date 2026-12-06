import { z } from "zod";

/** Every list endpoint caps `limit` here (PLAN/phase-2-design.md §3). */
export const PAGE_LIMIT_MAX = 100;
export const PAGE_LIMIT_DEFAULT = 20;

const limit = z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(PAGE_LIMIT_DEFAULT);

/** Query string of an offset-paged list (users, usage). */
export const OffsetPageQuerySchema = z.object({ limit, offset: z.coerce.number().int().min(0).default(0) });
export type OffsetPageQuery = z.infer<typeof OffsetPageQuerySchema>;

/** Query string of a keyset-paged list (audit log): `cursor` is the `nextCursor` of the previous page. */
export const CursorPageQuerySchema = z.object({ limit, cursor: z.string().min(1).max(200).optional() });
export type CursorPageQuery = z.infer<typeof CursorPageQuerySchema>;

/** Response schema of an offset page. */
export const offsetPageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int().min(0), limit: z.number().int(), offset: z.number().int() });
export type OffsetPage<T> = { items: T[]; total: number; limit: number; offset: number };

/** Response schema of a cursor page; `nextCursor` is null on the last page. */
export const cursorPageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });
export type CursorPage<T> = { items: T[]; nextCursor: string | null };
