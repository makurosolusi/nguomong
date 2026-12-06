import { describe, expect, test } from "bun:test";
import { Decoder } from "@evan/opus";
import { MP3_KBPS, OPUS_BITRATE, OUTPUT_RATE, createEncoder, type AudioFormat } from "./index";

const IN_RATE = 44100; // the engine's native rate; both codecs resample to OUTPUT_RATE
const SECONDS = 3;

/** Amplitude-modulated 440 Hz tone: tonal enough to check energy, varied enough to avoid degenerate packets. */
function tone(seconds = SECONDS): Float32Array {
  return Float32Array.from({ length: Math.round(IN_RATE * seconds) }, (_, i) => 0.4 * Math.sin((2 * Math.PI * 440 * i) / IN_RATE) * (0.6 + 0.4 * Math.sin(i / 5000)));
}

function encodeAll(format: AudioFormat, pcm: Float32Array, chunk: number): { bytes: Uint8Array; firstChunkBytes: number } {
  const enc = createEncoder(format, IN_RATE);
  const parts = [enc.header()];
  let firstChunkBytes = -1;
  for (let o = 0; o < pcm.length; o += chunk) {
    const out = enc.encode(pcm.subarray(o, o + chunk));
    if (firstChunkBytes < 0) firstChunkBytes = out.length;
    parts.push(out);
  }
  parts.push(enc.flush());
  return { bytes: Buffer.concat(parts), firstChunkBytes };
}

// Ogg parsing, independent of the muxer: CRC polynomial 0x04c11db7, no reflection.
function oggCrc(page: Uint8Array): number {
  let crc = 0;
  for (const b of page) {
    crc ^= b << 24;
    for (let k = 0; k < 8; k++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
    crc >>>= 0;
  }
  return crc;
}

interface OggPage {
  flags: number;
  granule: bigint;
  seq: number;
  packets: Uint8Array[];
  crcOk: boolean;
}

function parseOgg(bytes: Uint8Array): OggPage[] {
  const pages: OggPage[] = [];
  let at = 0;
  while (at < bytes.length) {
    expect(String.fromCharCode(...bytes.subarray(at, at + 4))).toBe("OggS");
    const v = new DataView(bytes.buffer, bytes.byteOffset + at);
    const nseg = v.getUint8(26);
    const lacing = Array.from(bytes.subarray(at + 27, at + 27 + nseg));
    const bodyLen = lacing.reduce((a, b) => a + b, 0);
    const end = at + 27 + nseg + bodyLen;
    const raw = Uint8Array.from(bytes.subarray(at, end)); // a copy: Buffer#slice would alias the input
    new DataView(raw.buffer).setUint32(22, 0, true);
    const packets: Uint8Array[] = [];
    let p = at + 27 + nseg;
    let len = 0;
    for (const l of lacing) {
      len += l;
      if (l < 255) {
        packets.push(bytes.subarray(p, p + len));
        p += len;
        len = 0;
      }
    }
    pages.push({ flags: v.getUint8(5), granule: v.getBigUint64(6, true), seq: v.getUint32(18, true), packets, crcOk: oggCrc(raw) === v.getUint32(22, true) });
    at = end;
  }
  return pages;
}

const text = (b: Uint8Array) => String.fromCharCode(...b);
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, s) => a + s * s, 0) / x.length);

describe("opus encoder (Ogg Opus)", () => {
  const pcm = tone();
  const { bytes } = encodeAll("opus", pcm, 8192);
  const pages = parseOgg(bytes);
  const expectedOut = Math.round(SECONDS * OUTPUT_RATE);

  test("content type and headers: OpusHead then OpusTags, BOS first, EOS last", () => {
    expect(createEncoder("opus", IN_RATE).contentType).toBe("audio/ogg");
    const head = pages[0] as OggPage;
    expect(head.flags & 0x02).toBe(0x02);
    expect(text((head.packets[0] as Uint8Array).subarray(0, 8))).toBe("OpusHead");
    const h = new DataView((head.packets[0] as Uint8Array).buffer, (head.packets[0] as Uint8Array).byteOffset);
    expect(h.getUint8(8)).toBe(1); // version
    expect(h.getUint8(9)).toBe(1); // mono
    expect(h.getUint32(12, true)).toBe(OUTPUT_RATE);
    expect(text((pages[1]?.packets[0] as Uint8Array).subarray(0, 8))).toBe("OpusTags");
    expect((pages.at(-1) as OggPage).flags & 0x04).toBe(0x04);
  });

  test("every page has a valid CRC and consecutive sequence numbers", () => {
    expect(pages.every((p) => p.crcOk)).toBe(true);
    expect(pages.map((p) => p.seq)).toEqual(pages.map((_, i) => i));
  });

  test("final granule = pre-skip + input length in 48 kHz units (duration matches the input)", () => {
    const preSkip = new DataView((pages[0]?.packets[0] as Uint8Array).buffer, (pages[0]?.packets[0] as Uint8Array).byteOffset).getUint16(10, true);
    const last = pages.at(-1) as OggPage;
    const out48k = Number(last.granule) - preSkip;
    expect(Math.abs(out48k / 48000 - SECONDS)).toBeLessThan(0.01);
    expect(expectedOut).toBeGreaterThan(0);
  });

  test("packets decode to audio of the input's loudness and length", () => {
    const dec = new Decoder({ channels: 1, sample_rate: 48000 });
    const packets = pages.slice(2).flatMap((p) => p.packets);
    const samples = packets.flatMap((pk) => {
      const raw = dec.decode(pk);
      const s16 = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
      return Array.from(s16, (v) => v / 32768);
    });
    const out = Float32Array.from(samples);
    expect(out.length).toBeGreaterThanOrEqual(SECONDS * 48000);
    const mid = out.subarray(48000, 96000);
    expect(rms(mid) / rms(pcm.subarray(IN_RATE, IN_RATE * 2))).toBeGreaterThan(0.7);
    expect(rms(mid) / rms(pcm.subarray(IN_RATE, IN_RATE * 2))).toBeLessThan(1.3);
  });

  test("bitrate lands near the target and chunk size does not change the packets", () => {
    const kbps = ((bytes.length * 8) / SECONDS) / 1000;
    expect(kbps).toBeGreaterThan((OPUS_BITRATE / 1000) * 0.5);
    expect(kbps).toBeLessThan((OPUS_BITRATE / 1000) * 1.3);
    // Odd chunk sizes exercise the frame carry-over: the packets (not the page framing) must be identical.
    const packetsOf = (b: Uint8Array) => Buffer.concat(parseOgg(b).slice(2).flatMap((p) => p.packets));
    expect(packetsOf(encodeAll("opus", pcm, 1000).bytes).equals(packetsOf(bytes))).toBe(true);
  });

  test("streams: the first chunk of a few hundred ms already yields bytes; flush emits the tail", () => {
    const enc = createEncoder("opus", IN_RATE);
    expect(enc.header().length).toBeGreaterThan(0);
    expect(enc.encode(pcm.subarray(0, IN_RATE / 2)).length).toBeGreaterThan(0);
    const tail = enc.flush();
    expect(text(tail.subarray(0, 4))).toBe("OggS");
    expect((parseOgg(tail).at(-1) as OggPage).flags & 0x04).toBe(0x04);
    expect(enc.flush().length).toBe(0);
  });

  test("empty stream still finishes with a valid EOS page", () => {
    const enc = createEncoder("opus", IN_RATE);
    const all = Buffer.concat([enc.header(), enc.flush()]);
    const p = parseOgg(all);
    expect(p.at(-1)?.flags).toBe(0x04);
    expect(p.every((x) => x.crcOk)).toBe(true);
  });
});

describe("mp3 encoder", () => {
  const pcm = tone();
  const { bytes } = encodeAll("mp3", pcm, 8192);

  test("content type, no header, MPEG-2 Layer III frame sync at the start", () => {
    const enc = createEncoder("mp3", IN_RATE);
    expect(enc.contentType).toBe("audio/mpeg");
    expect(enc.header().length).toBe(0);
    expect(bytes[0]).toBe(0xff);
    expect((bytes[1] as number) & 0xfe).toBe(0xf2); // sync + MPEG-2 (24 kHz) Layer III
  });

  test("size matches the constant bitrate and every frame has a sync word", () => {
    const frameBytes = Math.floor((144 * MP3_KBPS * 1000) / OUTPUT_RATE / 2); // 72 * kbps / kHz for MPEG-2 L3
    let frames = 0;
    for (let at = 0; at + 2 <= bytes.length; ) {
      expect(bytes[at]).toBe(0xff);
      expect(((bytes[at + 1] as number) & 0xe0) === 0xe0).toBe(true);
      const padding = ((bytes[at + 2] as number) >> 1) & 1;
      at += frameBytes + padding;
      frames++;
    }
    expect(frames * 576).toBeGreaterThanOrEqual(SECONDS * OUTPUT_RATE);
    expect(frames * 576).toBeLessThan((SECONDS + 0.2) * OUTPUT_RATE); // encoder delay + padding only
  });

  test("encoding in odd chunks gives the same bytes as in large chunks", () => {
    expect(Buffer.from(encodeAll("mp3", pcm, 777).bytes).equals(Buffer.from(bytes))).toBe(true);
  });

  test("flush emits the tail and concurrent streams stay independent", () => {
    const a = createEncoder("mp3", IN_RATE);
    const b = createEncoder("mp3", IN_RATE);
    const x = pcm.subarray(0, IN_RATE);
    const y = pcm.subarray(IN_RATE, IN_RATE * 2);
    const partsA = [a.encode(x)];
    const partsB = [b.encode(y)];
    partsA.push(a.encode(y));
    partsB.push(b.encode(x));
    partsA.push(a.flush());
    partsB.push(b.flush());
    const solo = createEncoder("mp3", IN_RATE);
    const soloBytes = Buffer.concat([solo.encode(x), solo.encode(y), solo.flush()]);
    expect(Buffer.concat(partsA).equals(soloBytes)).toBe(true);
    expect(partsA.at(-1)?.length).toBeGreaterThan(0);
  });
});

describe("existing formats keep working through createEncoder", () => {
  test("pcm is 24 kHz s16le and wav keeps its streaming header", () => {
    const pcm = tone(1);
    const p = createEncoder("pcm", IN_RATE);
    const n = p.encode(pcm).length + p.flush().length;
    expect(Math.abs(n / 2 - OUTPUT_RATE)).toBeLessThan(80);
    expect(createEncoder("wav", IN_RATE).header().length).toBe(44);
    expect(createEncoder("pcm", IN_RATE).contentType).toBe("audio/pcm");
  });
});
