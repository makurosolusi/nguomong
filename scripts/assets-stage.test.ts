import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stage } from "./assets-stage";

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
