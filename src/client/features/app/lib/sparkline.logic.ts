export interface SparkGeometry {
  /** SVG path of the line. */
  line: string;
  /** Same path closed down to the baseline, for the gradient fill. */
  area: string;
  /** One point per value, for hover markers. */
  points: { x: number; y: number }[];
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Maps a series onto a `width` x `height` box (y grows downward, `pad` keeps the stroke inside).
 * A flat or all-zero series draws a centered baseline; one point is a dot; an empty series draws nothing.
 */
export function sparkline(values: readonly number[], width: number, height: number, pad = 2): SparkGeometry {
  if (values.length === 0) return { line: "", area: "", points: [] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const x = (i: number) => (values.length === 1 ? width / 2 : pad + (i / (values.length - 1)) * innerW);
  const y = (v: number) => (span === 0 ? height / 2 : pad + (1 - (v - min) / span) * innerH);
  const pts = values.map((v, i) => ({ x: x(i), y: y(v) }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(p.x)} ${fmt(p.y)}`).join(" ");
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const area = `${line} L${fmt(last.x)} ${fmt(height)} L${fmt(first.x)} ${fmt(height)} Z`;
  return { line, area, points: pts };
}
