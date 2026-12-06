export type PageItem = number | "gap";

/** Number of pages for `total` rows; at least 1 so an empty table still shows "page 1". */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

/** Clamps `page` (1-based) into 1..count. */
export function clampPage(page: number, count: number): number {
  return Math.min(Math.max(1, Math.floor(page) || 1), count);
}

/** 1-based inclusive row range shown on `page`; from = to = 0 when there are no rows. */
export function rowRange(page: number, pageSize: number, total: number): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  return { from: (page - 1) * pageSize + 1, to: Math.min(page * pageSize, total) };
}

/** Page buttons to render: first, last, the current page ±`siblings`, and "gap" markers. Always the same length for stable layout. */
export function pageWindow(page: number, count: number, siblings = 1): PageItem[] {
  const slots = siblings * 2 + 5; // first + last + current window + two gaps
  if (count <= slots) return Array.from({ length: count }, (_, i) => i + 1);
  const left = Math.max(page - siblings, 1);
  const right = Math.min(page + siblings, count);
  const edge = siblings * 2 + 3; // items shown on the side that has no gap
  if (left <= 3) return [...range(1, edge), "gap", count];
  if (right >= count - 2) return [1, "gap", ...range(count - edge + 1, count)];
  return [1, "gap", ...range(left, right), "gap", count];
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
