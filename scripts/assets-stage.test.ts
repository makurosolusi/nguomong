import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stage, stageRuntime } from "./assets-stage";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "stage-test-"));
  const src = join(root, "src");
  const docs = join(root, "docs");
  mkdirSync(join(src, "onnx"), { recursive: true });
  mkdirSync(docs);
  writeFileSync(join(src, "onnx", "a.onnx"), "hello");
  writeFileSync(join(src, "onnx", "b.json"), "{}");
  writeFileSync(join(docs, "LICENSE"), "L");
  writeFileSync(join(docs, "USE_RESTRICTIONS.md"), "U");
  return { root, src, docs };
}

test("stages files with flat names, sha256 and size", () => {
  const { root, src, docs } = fixture();
  const out = join(root, "out");
  const m = stage(src, out, ["onnx/a.onnx", "onnx/b.json"], docs);
  expect(m.files[0]).toEqual({
    path: "model/onnx/a.onnx",
    releaseName: "onnx__a.onnx",
    sha256: createHash("sha256").update("hello").digest("hex"),
    size: 5,
  });
  expect(m.files).toHaveLength(2);
  expect(readFileSync(join(out, "onnx__b.json"), "utf8")).toBe("{}");
  expect(readFileSync(join(out, "LICENSE"), "utf8")).toBe("L");
});

test("missing source file errors naming the file", () => {
  const { root, src, docs } = fixture();
  expect(() => stage(src, join(root, "out"), ["onnx/a.onnx", "onnx/nope.json"], docs)).toThrow("nope.json");
});

test("stageRuntime tags each lib with its platform and a flat release name", () => {
  const { root } = fixture();
  const bin = join(root, "bin");
  mkdirSync(join(bin, "linux", "x64"), { recursive: true });
  mkdirSync(join(bin, "win32", "x64"), { recursive: true });
  writeFileSync(join(bin, "linux", "x64", "libonnxruntime.so.1"), "elf");
  writeFileSync(join(bin, "win32", "x64", "onnxruntime.dll"), "dll");
  const out = join(root, "out");
  const entries = stageRuntime(bin, out, { "linux-x64": "libonnxruntime.so.1", "win32-x64": "onnxruntime.dll" });
  expect(entries[0]).toEqual({
    path: "runtime/libonnxruntime.so.1",
    releaseName: "runtime__linux-x64__libonnxruntime.so.1",
    sha256: createHash("sha256").update("elf").digest("hex"),
    size: 3,
    platform: "linux-x64",
  });
  expect(readFileSync(join(out, "runtime__win32-x64__onnxruntime.dll"), "utf8")).toBe("dll");
  expect(() => stageRuntime(bin, out, { "darwin-arm64": "x.dylib" })).toThrow("x.dylib");
});
