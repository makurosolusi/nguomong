import { silence } from "./pcm";

const DEFAULT_CROSSFADE_MS = 10;
const QUARTER_TURN = Math.PI / 2;

/** Joins chunks as they arrive: crossfades the tail of the previous chunk with the head of the next. */
export class ChunkJoiner {
  private readonly sampleRate: number;
  private readonly cf: number;
  private tail: Float32Array | null = null;
  private fadeIn = false;

  constructor(opts: { sampleRate: number; crossfadeMs?: number }) {
    this.sampleRate = opts.sampleRate;
    this.cf = Math.round(((opts.crossfadeMs ?? DEFAULT_CROSSFADE_MS) * opts.sampleRate) / 1000);
  }

  /** Adds a chunk; returns samples safe to emit now (the last crossfade window is held back). */
  push(pcm: Float32Array, pauseAfterMs: number): Float32Array {
    let acc: Float32Array;
    const tail = this.tail;
    if (tail) {
      // ponytail: a chunk shorter than the crossfade keeps the unblended rest of the tail; fine for chunks >= crossfadeMs.
      acc = new Float32Array(Math.max(tail.length, pcm.length));
      acc.set(tail);
      for (let i = 0; i < pcm.length; i++) {
        if (i < tail.length) {
          const u = ((i + 1) / (tail.length + 1)) * QUARTER_TURN;
          acc[i] = (tail[i] as number) * Math.cos(u) + (pcm[i] as number) * Math.sin(u);
        } else {
          acc[i] = pcm[i] as number;
        }
      }
    } else {
      acc = pcm.slice();
      if (this.fadeIn) {
        for (let i = 0; i < Math.min(this.cf, acc.length); i++) {
          acc[i] = (acc[i] as number) * Math.sin(((i + 1) / (this.cf + 1)) * QUARTER_TURN);
        }
      }
    }
    this.tail = null;
    this.fadeIn = false;

    if (pauseAfterMs > 0) {
      const n = Math.min(this.cf, acc.length);
      const faded = acc.slice(acc.length - n);
      fadeOut(faded);
      this.fadeIn = true;
      return concat(concat(acc.slice(0, acc.length - n), faded), silence(pauseAfterMs, this.sampleRate));
    }
    const hold = Math.min(this.cf, acc.length);
    this.tail = acc.slice(acc.length - hold);
    return acc.slice(0, acc.length - hold);
  }

  /** Flushes the held tail with a fade-out. */
  end(): Float32Array {
    const t = this.tail ?? new Float32Array(0);
    this.tail = null;
    fadeOut(t);
    return t;
  }
}

function fadeOut(buf: Float32Array): void {
  const n = buf.length;
  for (let i = 0; i < n; i++) buf[i] = (buf[i] as number) * Math.cos(((i + 1) / (n + 1)) * QUARTER_TURN);
}

function concat(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
