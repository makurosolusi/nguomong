import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AssetManager } from "./index.ts";
import type { AssetManifest } from "./types.ts";

const entry = (path: string, platform?: string) => ({ path, releaseName: path.replace("/", "__"), sha256: "0".repeat(64), size: 1, platform });
const manifest: AssetManifest = {
  id: "t",
  releaseTag: "t",
  files: [entry("model/a.onnx"), entry("runtime/libx.so", "linux-x64"), entry("runtime/libx.dylib", "darwin-arm64")],
};

async function paths(platform?: string): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), "assets-platform-"));
  try {
    return (await new AssetManager({ dir, manifest, baseUrls: [], platform }).check()).files.map((f) => f.path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("only the runtime lib of the given platform is managed", async () => {
  expect(await paths("darwin-arm64")).toEqual(["model/a.onnx", "runtime/libx.dylib"]);
  expect(await paths("linux-x64")).toEqual(["model/a.onnx", "runtime/libx.so"]);
});

test("without a platform no runtime lib is managed (source runs use onnxruntime-node's own)", async () => {
  expect(await paths()).toEqual(["model/a.onnx"]);
});
