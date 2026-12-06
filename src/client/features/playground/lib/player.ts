const LEAD_SEC = 0.06;
const PEAK_WINDOW_SEC = 0.01;

/**
 * Gapless streaming player: PCM pushed as it arrives is scheduled back to back on the Web Audio timeline.
 * Keeps every sample so playback can be paused, sought and replayed after the stream ends.
 */
export class PcmPlayer {
  private readonly ctx = new AudioContext({ latencyHint: "interactive" });
  private readonly analyser = this.ctx.createAnalyser();
  private readonly sources = new Set<AudioBufferSourceNode>();
  private readonly chunks: Float32Array<ArrayBuffer>[] = [];
  private readonly levelBuf = new Uint8Array(256);
  private nextTime = 0;
  private origin = 0; // context time that corresponds to stream time 0
  private started = false;
  private finished = false;
  private paused = false;
  private closed = false;
  private totalSamples = 0;
  private windowPeak = 0;
  private windowFill = 0;
  /** Peak amplitude (0..1) per 10 ms of audio, for drawing the waveform. */
  readonly peaks: number[] = [];

  constructor(public sampleRate: number) {
    this.analyser.fftSize = 256;
    this.analyser.connect(this.ctx.destination);
    void this.ctx.resume();
  }

  get duration(): number {
    return this.totalSamples / this.sampleRate;
  }

  get position(): number {
    if (!this.started) return 0;
    return Math.min(Math.max(this.ctx.currentTime - this.origin, 0), this.duration);
  }

  get isPlaying(): boolean {
    return this.started && !this.paused && !this.hasEnded;
  }

  get hasEnded(): boolean {
    return this.finished && this.started && this.position >= this.duration - 0.005;
  }

  push(samples: Float32Array<ArrayBuffer>): void {
    if (this.closed) return;
    if (samples.length === 0) return;
    this.chunks.push(samples);
    this.totalSamples += samples.length;
    this.recordPeaks(samples);
    if (!this.started) {
      this.started = true;
      this.nextTime = this.ctx.currentTime + LEAD_SEC;
      this.origin = this.nextTime;
    } else if (this.nextTime < this.ctx.currentTime) {
      // Underrun: the stream arrived late. Slide the origin so position stays truthful.
      const gap = this.ctx.currentTime + LEAD_SEC / 2 - this.nextTime;
      this.nextTime += gap;
      this.origin += gap;
    }
    this.schedule(samples);
  }

  finish(): void {
    this.finished = true;
  }

  async pause(): Promise<void> {
    if (this.closed) return;
    this.paused = true;
    await this.ctx.suspend();
  }

  async resume(): Promise<void> {
    if (this.closed) return;
    if (this.hasEnded) this.seek(0);
    this.paused = false;
    await this.ctx.resume();
  }

  seek(sec: number): void {
    if (this.closed) return;
    const target = Math.min(Math.max(sec, 0), this.duration);
    for (const s of this.sources) {
      s.onended = null;
      s.stop();
    }
    this.sources.clear();
    this.nextTime = this.ctx.currentTime + LEAD_SEC / 2;
    this.origin = this.nextTime - target;
    const fromSample = Math.floor(target * this.sampleRate);
    let at = 0;
    for (const c of this.chunks) {
      if (at + c.length > fromSample) this.schedule(c.subarray(Math.max(0, fromSample - at)));
      at += c.length;
    }
  }

  /** Current output loudness, 0..1, for pulsing visuals. */
  level(): number {
    this.analyser.getByteTimeDomainData(this.levelBuf);
    let sum = 0;
    for (const b of this.levelBuf) sum += ((b - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / this.levelBuf.length) * 3);
  }

  async close(): Promise<void> {
    this.closed = true;
    for (const s of this.sources) s.onended = null;
    this.sources.clear();
    if (this.ctx.state !== "closed") await this.ctx.close();
  }

  private schedule(samples: Float32Array<ArrayBuffer>): void {
    const buffer = this.ctx.createBuffer(1, samples.length, this.sampleRate);
    buffer.copyToChannel(samples, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.analyser);
    src.onended = () => this.sources.delete(src);
    src.start(this.nextTime);
    this.sources.add(src);
    this.nextTime += buffer.duration;
  }

  private recordPeaks(samples: Float32Array): void {
    const window = Math.round(this.sampleRate * PEAK_WINDOW_SEC);
    for (const v of samples) {
      this.windowPeak = Math.max(this.windowPeak, Math.abs(v));
      if (++this.windowFill >= window) {
        this.peaks.push(this.windowPeak);
        this.windowPeak = 0;
        this.windowFill = 0;
      }
    }
  }
}
