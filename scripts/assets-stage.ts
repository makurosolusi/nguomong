import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

export const ASSET_SET_ID = "supertonic3-v1";
export const RELEASE_TAG = "assets-supertonic3-v1";
const VOICES = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"];
/** Files relative to the model dir (source layout == `model/<rel>` in the app). */
export const MODEL_FILES = [
  ...["duration_predictor.onnx", "text_encoder.onnx", "vector_estimator.onnx", "vocoder.onnx", "tts.json", "unicode_indexer.json"].map((f) => `onnx/${f}`),
  ...VOICES.map((v) => `voice_styles/${v}.json`),
];
const DOC_FILES = ["LICENSE", "USE_RESTRICTIONS.md"];
const ASSETS_DIR = join(import.meta.dir, "..", "assets");
/** The lib each build target preloads (src/server/tts/runtime), taken from the onnxruntime-node package that pins the version. darwin-x64 has none: that package ships no macOS x64 build. */
export const RUNTIME_LIBS: Record<string, string> = {
  "linux-x64": "libonnxruntime.so.1",
  "linux-arm64": "libonnxruntime.so.1",
  "darwin-arm64": "libonnxruntime.1.dylib",
  "win32-x64": "onnxruntime.dll",
};
const ORT_BIN_DIR = join(import.meta.dir, "..", "node_modules", "onnxruntime-node", "bin", "napi-v6");

export interface ManifestFile { path: string; releaseName: string; sha256: string; size: number; platform?: string }

/** Hashes and copies each file to `outDir` under a flat release name; returns the manifest. */
export function stage(sourceDir: string, outDir: string, files: string[] = MODEL_FILES, docDir = ASSETS_DIR) {
  const missing = [...files.map((f) => join(sourceDir, f)), ...DOC_FILES.map((f) => join(docDir, f))].filter((p) => !existsSync(p));
  if (missing.length) throw new Error(`missing source file(s): ${missing.join(", ")}`);
  mkdirSync(outDir, { recursive: true });
  const entries: ManifestFile[] = files.map((rel) => {
    const src = join(sourceDir, rel);
    const releaseName = rel.replaceAll("/", "__");
    copyFileSync(src, join(outDir, releaseName));
    return { path: `model/${rel}`, releaseName, sha256: createHash("sha256").update(readFileSync(src)).digest("hex"), size: statSync(src).size };
  });
  for (const d of DOC_FILES) copyFileSync(join(docDir, d), join(outDir, d));
  return { id: ASSET_SET_ID, releaseTag: RELEASE_TAG, files: entries };
}

/** Hashes and copies each platform's runtime lib to `outDir` as `runtime__<platform>__<lib>`; returns its manifest entries. */
export function stageRuntime(binDir: string, outDir: string, libs = RUNTIME_LIBS): ManifestFile[] {
  const src = (platform: string) => join(binDir, ...platform.split("-"), libs[platform] as string);
  const missing = Object.keys(libs).map(src).filter((p) => !existsSync(p));
  if (missing.length) throw new Error(`missing runtime lib(s): ${missing.join(", ")}`);
  mkdirSync(outDir, { recursive: true });
  return Object.keys(libs).map((platform) => {
    const releaseName = `runtime__${platform}__${libs[platform]}`;
    copyFileSync(src(platform), join(outDir, releaseName));
    const bytes = readFileSync(src(platform));
    return { path: `runtime/${libs[platform]}`, releaseName, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length, platform };
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const o = args.indexOf("--out");
  const out = o >= 0 ? args.splice(o, 2)[1] : undefined;
  const source = args[0] ?? join(homedir(), ".wibu", "tts", "model");
  const outDir = out ?? mkdtempSync(join(tmpdir(), "assets-stage-"));
  try {
    const manifest = stage(source, outDir);
    manifest.files.push(...stageRuntime(ORT_BIN_DIR, outDir));
    const mp = join(ASSETS_DIR, `manifest.${ASSET_SET_ID}.json`);
    mkdirSync(dirname(mp), { recursive: true });
    writeFileSync(mp, JSON.stringify(manifest, null, 2) + "\n");
    console.log(`staged ${manifest.files.length} files + ${DOC_FILES.length} docs in ${outDir}; wrote ${basename(mp)}`);
  } catch (e) {
    console.error(`assets-stage failed: ${(e as Error).message}`);
    process.exit(1);
  }
}
