import { describe, expect, test } from "bun:test";
import { groupOf, summarizeAssets } from "./assets";

describe("assets", () => {
  test("groups files by role", () => {
    expect(groupOf("onnx/vector_estimator.onnx")).toBe("model");
    expect(groupOf("voice_styles/F1.json")).toBe("voices");
    expect(groupOf("tts.json")).toBe("other");
  });

  test("summarizes progress, speed and ETA per group", () => {
    const s = summarizeAssets(
      [
        { path: "onnx/a.onnx", state: "downloading", bytesDone: 100, size: 400 },
        { path: "onnx/b.onnx", state: "ready", bytesDone: 0, size: 100 },
        { path: "voice_styles/F1.json", state: "missing", bytesDone: 0, size: 100 },
      ],
      { "onnx/a.onnx": 50 },
    );
    expect(s.groups.map((g) => [g.id, g.fraction])).toEqual([
      ["model", 0.4],
      ["voices", 0],
    ]);
    expect(s.bytesPerSec).toBe(50);
    expect(s.fraction).toBeCloseTo(200 / 600);
    expect(s.etaSec).toBe(8);
  });

  test("no ETA without a running download", () => {
    expect(summarizeAssets([{ path: "x.bin", state: "missing", bytesDone: 0, size: 10 }], {}).etaSec).toBeNull();
  });
});
