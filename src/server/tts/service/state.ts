import type { AssetProgress, AssetStatus } from "../../assets";
import type { SpeechEngine } from "./pipeline";

/** Shape of the `assets` object in /api/ready and of every /api/assets/events message. */
export interface AssetsView {
  ready: boolean;
  bytesDone: number;
  bytesTotal: number;
  bytesPerSec: number;
  etaSec: number | null;
  state: "ready" | "downloading" | "missing" | "error";
  error?: string;
}

export type EngineState = "idle" | "loading" | "ready" | "error";

const NO_WORKERS_ERROR = "engine_unavailable: No synthesis worker is running. Check the server log.";

export const EMPTY_ASSETS: AssetsView = { ready: false, bytesDone: 0, bytesTotal: 0, bytesPerSec: 0, etaSec: null, state: "missing" };

/** Folds per-file asset status and download progress into one AssetsView. */
export function summarizeAssets(status: AssetStatus, opts: { downloading: boolean; error?: string; speeds?: Map<string, AssetProgress> }): AssetsView {
  const bytesTotal = status.files.reduce((n, f) => n + f.size, 0);
  let bytesDone = 0;
  let bytesPerSec = 0;
  for (const f of status.files) {
    const live = opts.speeds?.get(f.path);
    bytesDone += f.state === "ready" ? f.size : Math.max(f.bytesDone, live?.bytesDone ?? 0);
    if (live && live.bytesDone < f.size) bytesPerSec += live.bytesPerSec;
  }
  const state = status.ready ? "ready" : opts.error ? "error" : opts.downloading ? "downloading" : "missing";
  const speed = state === "downloading" ? Math.round(bytesPerSec) : 0;
  return {
    ready: status.ready, bytesDone, bytesTotal, bytesPerSec: speed,
    etaSec: speed > 0 ? Math.ceil((bytesTotal - bytesDone) / speed) : null,
    state, ...(opts.error ? { error: opts.error } : {}),
  };
}

/** Mutable server-side facts the routes report: asset download state and the (maybe not yet loaded) engine. */
export class ServiceState {
  engine?: SpeechEngine;
  engineState: EngineState = "idle";
  engineError?: string;
  /** Set by startup wiring: starts a download if none is running; returns whether it started one. */
  startPull?: () => boolean;
  private assets: AssetsView = EMPTY_ASSETS;
  private readonly subs = new Set<(a: AssetsView) => void>();

  assetsView(): AssetsView {
    return this.assets;
  }

  setAssets(view: AssetsView): void {
    this.assets = view;
    for (const fn of this.subs) fn(view);
  }

  get subscriberCount(): number {
    return this.subs.size;
  }

  subscribe(fn: (a: AssetsView) => void): () => void {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  }

  engineView(): { state: EngineState; workers: number; warm: number; queued: number; active: number; error?: string } {
    const s = this.engine?.stats() ?? { workers: 0, warm: 0, queued: 0, active: 0 };
    if (this.engineState === "ready" && s.workers > 0 && s.warm === 0) return { state: "error", ...s, error: NO_WORKERS_ERROR };
    return { state: this.engineState, ...s, ...(this.engineError ? { error: this.engineError } : {}) };
  }

  /** Ready needs a warm worker: with every worker dead (crashed, respawn pending or given up) requests would only queue until timeout. */
  isReady(): boolean {
    return this.assets.ready && this.engineState === "ready" && this.engine !== undefined && this.engineView().state === "ready";
  }
}
