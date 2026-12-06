import { expect, test } from "bun:test";
import { loadOrt, runtimeLibName } from "./index";

test("lib name per platform", () => {
  expect(runtimeLibName("darwin")).toBe("libonnxruntime.1.dylib");
  expect(runtimeLibName("linux")).toBe("libonnxruntime.so.1");
  expect(runtimeLibName("win32")).toBe("onnxruntime.dll");
  expect(runtimeLibName("freebsd")).toBeNull();
});

test("loadOrt from source works without runtimeDir", async () => {
  const ort = await loadOrt({});
  expect(typeof ort.InferenceSession.create).toBe("function");
});

test("loadOrt reports a missing lib with its path", async () => {
  await expect(loadOrt({ runtimeDir: "/nonexistent-dir" })).rejects.toThrow("/nonexistent-dir");
});
