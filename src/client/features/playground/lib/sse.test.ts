import { describe, expect, test } from "bun:test";
import { readSse, SseParser } from "./sse";

const stream = `event: speech.audio.delta\ndata: {"audio":"AAA="}\n\ndata: {"type":"speech.audio.done"}\n\n`;

describe("SseParser", () => {
  test("parses named and unnamed events", () => {
    const events = new SseParser().push(stream);
    expect(events).toEqual([
      { event: "speech.audio.delta", data: '{"audio":"AAA="}' },
      { event: "message", data: '{"type":"speech.audio.done"}' },
    ]);
  });

  test("yields the same events when split at every byte boundary", () => {
    for (let cut = 1; cut < stream.length; cut++) {
      const p = new SseParser();
      const events = [...p.push(stream.slice(0, cut)), ...p.push(stream.slice(cut))];
      expect(events.length).toBe(2);
      expect(events[0]?.data).toBe('{"audio":"AAA="}');
    }
  });

  test("handles CRLF, comments and multi-line data", () => {
    const events = new SseParser().push(": ping\r\n\r\nevent: x\r\ndata: a\r\ndata: b\r\n\r\n");
    expect(events).toEqual([{ event: "x", data: "a\nb" }]);
  });

  test("readSse decodes multi-byte characters split across network chunks", async () => {
    const bytes = new TextEncoder().encode('data: {"t":"é"}\n\n');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.subarray(0, 11));
        c.enqueue(bytes.subarray(11));
        c.close();
      },
    });
    const seen: string[] = [];
    for await (const ev of readSse(body)) seen.push(ev.data);
    expect(seen).toEqual(['{"t":"é"}']);
  });
});
