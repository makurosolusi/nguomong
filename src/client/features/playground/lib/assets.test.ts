import { describe, expect, test } from "bun:test";
import type { AssetsView, EngineView } from "./api";
import { assetFraction, warmingPhase } from "./assets";

const assets = (p: Partial<AssetsView> = {}): AssetsView => ({ ready: false, bytesDone: 0, bytesTotal: 0, bytesPerSec: 0, etaSec: null, state: "missing", ...p });
const engine = (p: Partial<EngineView> = {}): EngineView => ({ state: "idle", workers: 0, warm: 0, queued: 0, active: 0, ...p });

describe("assets", () => {
  test("fraction follows aggregate bytes and clamps", () => {
    expect(assetFraction(assets({ bytesDone: 100, bytesTotal: 400 }))).toBe(0.25);
    expect(assetFraction(assets({ bytesDone: 500, bytesTotal: 400 }))).toBe(1);
    expect(assetFraction(assets())).toBe(0);
    expect(assetFraction(assets({ ready: true }))).toBe(1);
  });

  test("phase distinguishes idle, download, engine load and failure", () => {
    expect(warmingPhase(assets(), engine())).toBe("waiting");
    expect(warmingPhase(assets({ state: "downloading" }), engine())).toBe("downloading");
    expect(warmingPhase(assets({ ready: true, state: "ready" }), engine({ state: "loading" }))).toBe("loading");
    expect(warmingPhase(assets({ state: "error", error: "offline" }), engine())).toBe("failed");
    expect(warmingPhase(assets({ ready: true, state: "ready" }), engine({ state: "error" }))).toBe("failed");
  });
});
