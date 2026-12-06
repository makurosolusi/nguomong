import { expect, test } from "bun:test";
import { FakeEngine, createTestApp } from "../../app.fixtures";
import { createLogger } from "../../logger";
import type { AssetProgress, AssetStatus } from "../../assets";
import { MAX_SSE_SUBSCRIBERS } from "../../routes/ops.route";
import { startBackground, type AssetSource } from "./bootstrap";
import { ServiceState, type AssetsView } from "./state";

const MISSING: AssetStatus = { ready: false, files: [{ path: "model/a.onnx", state: "missing", bytesDone: 0, size: 1000 }] };
const READY: AssetStatus = { ready: true, files: [{ path: "model/a.onnx", state: "ready", bytesDone: 1000, size: 1000 }] };
const logger = createLogger({ level: "silent", format: "json" });

function fakeAssets(pull: (on?: (p: AssetProgress) => void) => Promise<AssetStatus>, initial = MISSING): AssetSource {
  return { check: async () => initial, pull: (on) => pull(on), modelDir: () => "/model" };
}

function engineFactory() {
  const engine = Object.assign(new FakeEngine(), { closed: false, close: async function (this: { closed: boolean }) { this.closed = true; } });
  return { engine, make: async () => engine };
}

test("engine loads right away when assets are already present", async () => {
  const state = new ServiceState();
  const { engine, make } = engineFactory();
  const s = startBackground({ config: { assetsAutoDownload: false }, state, logger, assets: fakeAssets(async () => READY, READY), makeEngine: make });
  await s.done;
  expect(state.isReady()).toBe(true);
  expect(state.assetsView().state).toBe("ready");
  await s.stop();
  expect(engine.closed).toBe(true);
});

test("missing assets with auto-download off: stays not-ready, engine untouched, manual pull starts a download", async () => {
  const state = new ServiceState();
  let pulls = 0;
  const { make } = engineFactory();
  const s = startBackground({
    config: { assetsAutoDownload: false }, state, logger, makeEngine: make,
    assets: fakeAssets(async () => (pulls++, READY)),
  });
  await s.done;
  expect(state.isReady()).toBe(false);
  expect(state.assetsView()).toMatchObject({ state: "missing", ready: false, bytesTotal: 1000 });
  expect(state.engineState).toBe("idle");
  expect(state.startPull?.()).toBe(true);
  expect(state.startPull?.()).toBe(false); // already running
  await Bun.sleep(10);
  expect(pulls).toBe(1);
  expect(state.isReady()).toBe(true);
  await s.stop();
});

test("auto-download: readiness flips when assets arrive, progress is pushed to subscribers", async () => {
  const state = new ServiceState();
  const seen: AssetsView[] = [];
  state.subscribe((a) => seen.push(a));
  const { make } = engineFactory();
  const s = startBackground({
    config: { assetsAutoDownload: true }, state, logger, makeEngine: make,
    assets: fakeAssets(async (on) => {
      on?.({ path: "model/a.onnx", bytesDone: 400, size: 1000, bytesPerSec: 200 });
      return READY;
    }),
  });
  await s.done;
  const downloading = seen.find((a) => a.state === "downloading");
  expect(downloading).toMatchObject({ bytesDone: 400, bytesTotal: 1000, bytesPerSec: 200, etaSec: 3 });
  expect(seen.at(-1)).toMatchObject({ ready: true, state: "ready" });
  expect(state.isReady()).toBe(true);
  await s.stop();
});

test("download failure surfaces as assets.state=error and the server stays not-ready", async () => {
  const state = new ServiceState();
  const { make } = engineFactory();
  const s = startBackground({
    config: { assetsAutoDownload: true }, state, logger, makeEngine: make,
    assets: fakeAssets(async () => {
      throw new Error("HTTP 503 from mirror");
    }),
  });
  await s.done;
  expect(state.assetsView()).toMatchObject({ state: "error", error: expect.stringMatching(/^asset_download_failed: /), ready: false });
  expect(JSON.stringify(state.assetsView())).not.toContain("mirror");
  expect(state.isReady()).toBe(false);
  await s.stop();
});

test("engine start failure is reported in engine.state=error, not thrown", async () => {
  const state = new ServiceState();
  const s = startBackground({
    config: { assetsAutoDownload: false }, state, logger, assets: fakeAssets(async () => READY, READY),
    makeEngine: async () => {
      throw new Error("bad model");
    },
  });
  await s.done;
  expect(state.engineView()).toMatchObject({ state: "error", error: expect.stringMatching(/^engine_start_failed: /) });
  expect(JSON.stringify(state.engineView())).not.toContain("bad model");
  expect(state.isReady()).toBe(false);
});

test("GET /api/assets/events sends the current view and closes once ready", async () => {
  const t = createTestApp({ engine: null });
  const res = await t.call("/api/assets/events");
  expect(res.headers.get("content-type")).toBe("text/event-stream");
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  const first = dec.decode((await reader.read()).value);
  expect(first.startsWith("data: ")).toBe(true);
  expect(JSON.parse(first.slice(6))).toMatchObject({ ready: false, state: "missing" });
  t.state.setAssets({ ready: false, bytesDone: 5, bytesTotal: 10, bytesPerSec: 1, etaSec: 5, state: "downloading" });
  expect(JSON.parse(dec.decode((await reader.read()).value).slice(6))).toMatchObject({ state: "downloading", etaSec: 5 });
  t.state.setAssets({ ready: true, bytesDone: 10, bytesTotal: 10, bytesPerSec: 0, etaSec: null, state: "ready" });
  expect(JSON.parse(dec.decode((await reader.read()).value).slice(6))).toMatchObject({ ready: true });
  expect((await reader.read()).done).toBe(true);
});

test("GET /api/assets/events refuses subscriber 33 with 503 and frees the slot when a client leaves", async () => {
  const t = createTestApp({ engine: null });
  const ctls = Array.from({ length: MAX_SSE_SUBSCRIBERS }, () => new AbortController());
  const open = await Promise.all(ctls.map((c) => t.app.handle(new Request("http://localhost/api/assets/events", { signal: c.signal }))));
  expect(open.every((r) => r.status === 200)).toBe(true);
  expect(t.state.subscriberCount).toBe(MAX_SSE_SUBSCRIBERS);
  const refused = await t.call("/api/assets/events");
  expect(refused.status).toBe(503);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("too_many_streams");
  ctls[0]?.abort();
  expect(t.state.subscriberCount).toBe(MAX_SSE_SUBSCRIBERS - 1);
  const again = await t.call("/api/assets/events");
  expect(again.status).toBe(200);
  for (const c of ctls) c.abort();
  await again.body?.cancel();
});
