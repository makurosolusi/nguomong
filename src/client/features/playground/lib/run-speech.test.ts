import { describe, expect, test } from "bun:test";
import { consumeSpeechEvents } from "./run-speech";

async function* events(...data: object[]) {
  for (const d of data) yield { data: JSON.stringify(d) };
}
const done = { type: "speech.audio.done", usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } };
const delta = { type: "speech.audio.delta", audio: "AAA=" };

describe("consumeSpeechEvents", () => {
  test("reports complete only when speech.audio.done arrives", async () => {
    let bytes = 0;
    const sink = { delta: (b: Uint8Array) => void (bytes += b.length), chunk: () => {} };
    expect(await consumeSpeechEvents(events(delta, done), sink)).toBe(true);
    expect(bytes).toBe(2);
  });

  test("a stream that ends without done is interrupted, keeping the audio already received", async () => {
    let bytes = 0;
    const sink = { delta: (b: Uint8Array) => void (bytes += b.length), chunk: () => {} };
    expect(await consumeSpeechEvents(events(delta, delta), sink)).toBe(false);
    expect(bytes).toBe(4);
  });
});
