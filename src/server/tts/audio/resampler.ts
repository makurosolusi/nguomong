const HALF_TAPS = 32; // input samples each side of the centre; Blackman window, ~3.8 kHz transition at 44.1 kHz
const CUTOFF_MARGIN = 0.9; // low-pass edge as a fraction of the lower Nyquist

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Streaming polyphase windowed-sinc resampler; filter history persists across process() calls. */
export class Resampler {
  private readonly up: number;
  private readonly down: number;
  private readonly kernels: Float32Array[] = [];
  private hist = new Float32Array(HALF_TAPS - 1); // leading zeros = silence before the stream
  private base = HALF_TAPS - 1; // index in `hist` of the input sample at the current output position
  private phase = 0;

  constructor(fromRate: number, toRate: number) {
    const g = gcd(fromRate, toRate);
    this.up = toRate / g;
    this.down = fromRate / g;
    const fc = 0.5 * Math.min(1, toRate / fromRate) * CUTOFF_MARGIN; // cycles per input sample
    for (let p = 0; p < this.up; p++) {
      const k = new Float32Array(HALF_TAPS * 2);
      let sum = 0;
      for (let i = 0; i < k.length; i++) {
        const x = i - (HALF_TAPS - 1) - p / this.up;
        const t = x / HALF_TAPS;
        const arg = Math.PI * 2 * fc * x;
        const sinc = x === 0 ? 1 : Math.sin(arg) / arg;
        const win = Math.abs(t) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * t) + 0.08 * Math.cos(2 * Math.PI * t);
        k[i] = 2 * fc * sinc * win;
        sum += k[i] as number;
      }
      for (let i = 0; i < k.length; i++) k[i] = (k[i] as number) / sum; // unity DC gain
      this.kernels.push(k);
    }
  }

  /** Consumes `input` and returns every output sample whose filter window is fully available. */
  process(input: Float32Array): Float32Array {
    const buf = new Float32Array(this.hist.length + input.length);
    buf.set(this.hist);
    buf.set(input, this.hist.length);
    const out: number[] = [];
    while (this.base + HALF_TAPS <= buf.length - 1) {
      const k = this.kernels[this.phase] as Float32Array;
      const start = this.base - (HALF_TAPS - 1);
      let acc = 0;
      for (let i = 0; i < k.length; i++) acc += (k[i] as number) * (buf[start + i] as number);
      out.push(acc);
      this.phase += this.down;
      this.base += Math.floor(this.phase / this.up);
      this.phase %= this.up;
    }
    const keepFrom = Math.max(0, this.base - (HALF_TAPS - 1));
    this.hist = buf.slice(keepFrom);
    this.base -= keepFrom;
    return Float32Array.from(out);
  }

  /** Feeds trailing zeros so the last input samples reach the output; call once at end of stream. */
  flush(): Float32Array {
    return this.process(new Float32Array(HALF_TAPS));
  }
}

/** One-shot resample of a whole buffer from `fromRate` to `toRate`. */
export function resample(pcm: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return pcm.slice();
  const r = new Resampler(fromRate, toRate);
  const a = r.process(pcm);
  const b = r.flush();
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
