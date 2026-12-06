import type { AssetsView, EngineView } from "./api";

export type WarmingPhase = "waiting" | "downloading" | "loading" | "failed";

/** 0..1 share of the model files on disk (0 until the server knows the total). */
export function assetFraction(a: Pick<AssetsView, "bytesDone" | "bytesTotal" | "ready">): number {
  if (a.ready) return 1;
  return a.bytesTotal > 0 ? Math.min(1, a.bytesDone / a.bytesTotal) : 0;
}

/** What the warming screen should say: nothing started, downloading, loading the engine, or a failure. */
export function warmingPhase(assets: AssetsView, engine: EngineView): WarmingPhase {
  if (assets.state === "error" || engine.state === "error") return "failed";
  if (assets.ready) return "loading";
  return assets.state === "downloading" ? "downloading" : "waiting";
}
