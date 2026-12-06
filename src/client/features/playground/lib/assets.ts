import type { AssetFileStatus } from "./api";

export type AssetGroupId = "model" | "voices" | "other";

export interface AssetGroup {
  id: AssetGroupId;
  bytesDone: number;
  size: number;
  /** 0..1 */
  fraction: number;
}

export interface AssetSummary {
  groups: AssetGroup[];
  fraction: number;
  bytesPerSec: number;
  etaSec: number | null;
}

export function groupOf(path: string): AssetGroupId {
  if (path.includes("voice_styles")) return "voices";
  if (path.endsWith(".onnx") || path.startsWith("onnx/") || path.includes("/onnx/")) return "model";
  return "other";
}

/** Rolls per-file status up into progress groups with an overall speed and ETA. */
export function summarizeAssets(files: AssetFileStatus[], speeds: Record<string, number>): AssetSummary {
  const order: AssetGroupId[] = ["model", "voices", "other"];
  const sums = new Map<AssetGroupId, { done: number; size: number }>();
  let bytesPerSec = 0;
  for (const f of files) {
    const g = groupOf(f.path);
    const s = sums.get(g) ?? { done: 0, size: 0 };
    s.done += f.state === "ready" ? f.size : Math.min(f.bytesDone, f.size);
    s.size += f.size;
    sums.set(g, s);
    if (f.state === "downloading") bytesPerSec += speeds[f.path] ?? 0;
  }
  const groups = order.flatMap((id): AssetGroup[] => {
    const s = sums.get(id);
    return s ? [{ id, bytesDone: s.done, size: s.size, fraction: s.size > 0 ? s.done / s.size : 1 }] : [];
  });
  const done = groups.reduce((n, g) => n + g.bytesDone, 0);
  const size = groups.reduce((n, g) => n + g.size, 0);
  return {
    groups,
    fraction: size > 0 ? done / size : 0,
    bytesPerSec,
    etaSec: bytesPerSec > 0 ? (size - done) / bytesPerSec : null,
  };
}
