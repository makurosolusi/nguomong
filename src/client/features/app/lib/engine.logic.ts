import type { ReadyView } from "../../../../shared/ops.schema";

export type EngineChipKind = "checking" | "ready" | "warming" | "error";
export interface EngineChip {
  kind: EngineChipKind;
  tone: "ok" | "warm" | "bad" | "idle";
  /** Asset download progress 0..1 while warming, when the total is known. */
  fraction: number | null;
  queued: number;
}

/** Collapses /api/ready into one chip: error wins, then ready, else warming (downloading or loading the model). */
export function engineChip(state: ReadyView | null): EngineChip {
  if (!state) return { kind: "checking", tone: "idle", fraction: null, queued: 0 };
  const { assets, engine } = state;
  if (engine.state === "error" || assets.state === "error") return { kind: "error", tone: "bad", fraction: null, queued: 0 };
  if (state.ready) return { kind: "ready", tone: "ok", fraction: null, queued: engine.queued };
  const fraction = assets.bytesTotal > 0 && !assets.ready ? Math.min(1, assets.bytesDone / assets.bytesTotal) : null;
  return { kind: "warming", tone: "warm", fraction, queued: 0 };
}
