const CRC_POLY = 0x04c11db7;
const MAX_SEGMENTS = 255;
const LACING_MAX = 255;
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ CRC_POLY : r << 1;
  return r >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0;
  for (const b of data) crc = ((crc << 8) ^ (CRC_TABLE[((crc >>> 24) ^ b) & 0xff] as number)) >>> 0;
  return crc;
}

export const OGG_BOS = 0x02;
export const OGG_EOS = 0x04;

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Minimal Ogg muxer for one logical stream: packs whole packets into pages (RFC 3533). */
export class OggWriter {
  private seq = 0;
  constructor(private readonly serial: number) {}

  /** One page; the caller keeps `packets` within 255 lacing segments (use `pages` to split automatically). */
  page(packets: Uint8Array[], granule: bigint, flags = 0): Uint8Array {
    const lacing: number[] = [];
    for (const p of packets) {
      for (let n = p.length; ; n -= LACING_MAX) {
        lacing.push(Math.min(n, LACING_MAX));
        if (n < LACING_MAX) break;
      }
    }
    const body = concat(packets);
    const out = new Uint8Array(27 + lacing.length + body.length);
    const v = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53, 0, flags]); // "OggS", version 0
    v.setBigUint64(6, BigInt.asUintN(64, granule), true);
    v.setUint32(14, this.serial, true);
    v.setUint32(18, this.seq++, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    out.set(body, 27 + lacing.length);
    v.setUint32(22, crc32(out), true); // checksum field is zero while hashing
    return out;
  }

  /** Splits `packets` over as many pages as the segment limit needs; `granuleOf(i)` is the granule after packet i. */
  pages(packets: Uint8Array[], granuleOf: (lastIndex: number) => bigint, flagsLast = 0): Uint8Array[] {
    const pages: Uint8Array[] = [];
    let start = 0;
    let segs = 0;
    for (let i = 0; i < packets.length; i++) {
      const need = Math.floor((packets[i] as Uint8Array).length / LACING_MAX) + 1;
      if (segs + need > MAX_SEGMENTS) {
        pages.push(this.page(packets.slice(start, i), granuleOf(i - 1)));
        start = i;
        segs = 0;
      }
      segs += need;
    }
    if (start < packets.length) pages.push(this.page(packets.slice(start), granuleOf(packets.length - 1), flagsLast));
    return pages;
  }
}
