// Worker pool + FIFO queue in front of the model workers (D5: inference never runs on the main thread).
import {
  EngineTimeoutError, EngineUnavailableError, QueueFullError, RESPAWN_BACKOFF_MS, validateRequest,
  type EngineOptions, type SynthRequest, type WorkerIn, type WorkerOut,
} from "./types";

interface Job {
  id: number;
  req: SynthRequest;
  resolve: (pcm: Float32Array) => void;
  reject: (err: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  onStart?: () => void;
  onAbort?: () => void;
  settled: boolean;
}

interface Slot {
  worker?: Worker;
  state: "starting" | "idle" | "busy" | "dead";
  /** Kept after the caller gave up (abort/timeout) until the worker answers, so the slot stays busy. */
  job?: Job;
  /** A respawn is scheduled or running, so the slot may come back. */
  respawning?: boolean;
}

const WORKER_URL = new URL("./worker.ts", import.meta.url);

export class TtsEngine {
  sampleRate = 0;
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private nextId = 1;
  private closing = false;
  private drainWaiters: Array<() => void> = [];

  private constructor(private opts: EngineOptions) {}

  /** Spawns the workers, loads the model in each and runs a warm-up synthesis. */
  static async create(opts: EngineOptions): Promise<TtsEngine> {
    const engine = new TtsEngine(opts);
    engine.slots = Array.from({ length: opts.workers }, () => ({ state: "starting" as const }));
    try {
      await Promise.all(engine.slots.map((s) => engine.spawn(s)));
    } catch (err) {
      await engine.close();
      throw err;
    }
    return engine;
  }

  stats(): { workers: number; warm: number; queued: number; active: number } {
    return {
      workers: this.slots.length,
      warm: this.slots.filter((s) => s.state === "idle" || s.state === "busy").length,
      queued: this.queue.length,
      active: this.slots.filter((s) => s.state === "busy").length,
    };
  }

  /** `onStart` fires when the job leaves the queue and is handed to a worker (exact queue wait). */
  synth(req: SynthRequest, signal?: AbortSignal, onStart?: () => void): Promise<Float32Array> {
    try {
      validateRequest(req);
    } catch (err) {
      return Promise.reject(err);
    }
    if (this.closing) return Promise.reject(new Error("engine is closed"));
    if (!this.slots.some((s) => s.state !== "dead" || s.respawning)) return Promise.reject(new EngineUnavailableError("no synthesis worker is running"));
    if (signal?.aborted) return Promise.reject(abortError());
    if (!this.idleSlot() && this.queue.length >= this.opts.queueMax)
      return Promise.reject(new QueueFullError(`synth queue is full (queueMax=${this.opts.queueMax})`));

    return new Promise((resolve, reject) => {
      const job: Job = { id: this.nextId++, req, resolve, reject, signal, onStart, settled: false };
      job.timer = setTimeout(() => {
        this.queue = this.queue.filter((j) => j !== job);
        this.cancelRunning(job);
        this.settle(job, () => reject(new EngineTimeoutError(`synth timed out after ${this.opts.timeoutMs} ms (voice=${req.voice}, lang=${req.lang})`)));
      }, this.opts.timeoutMs);
      if (signal) {
        job.onAbort = () => {
          this.queue = this.queue.filter((j) => j !== job);
          this.cancelRunning(job);
          this.settle(job, () => reject(abortError()));
        };
        signal.addEventListener("abort", job.onAbort, { once: true });
      }
      this.queue.push(job);
      this.dispatch();
    });
  }

  /** Rejects queued jobs, waits for in-flight ones, then terminates the workers. */
  async close(): Promise<void> {
    this.closing = true;
    for (const job of this.queue.splice(0)) this.settle(job, () => job.reject(new Error("engine closed before the request started")));
    if (this.slots.some((s) => s.job)) await new Promise<void>((r) => this.drainWaiters.push(r));
    for (const s of this.slots) s.worker?.terminate();
  }

  private idleSlot(): Slot | undefined {
    return this.slots.find((s) => s.state === "idle");
  }

  /** If `job` is on a worker, tells it to stop at the next step so the slot frees early. */
  private cancelRunning(job: Job): void {
    const slot = this.slots.find((s) => s.job === job);
    slot?.worker?.postMessage({ type: "cancel", id: job.id } satisfies WorkerIn);
  }

  private settle(job: Job, fn: () => void): void {
    if (job.settled) return;
    job.settled = true;
    clearTimeout(job.timer);
    if (job.onAbort) job.signal?.removeEventListener("abort", job.onAbort);
    fn();
  }

  private dispatch(): void {
    for (let slot = this.idleSlot(); slot && this.queue.length; slot = this.idleSlot()) {
      const job = this.queue.shift()!;
      slot.state = "busy";
      slot.job = job;
      job.onStart?.();
      slot.worker!.postMessage({ type: "synth", id: job.id, req: job.req } satisfies WorkerIn);
    }
  }

  private releaseDrain(): void {
    if (this.closing && !this.slots.some((s) => s.job)) for (const r of this.drainWaiters.splice(0)) r();
  }

  /** Retries a crashed slot with backoff; when every attempt fails the slot stays dead, and if it was the last one the queue is failed. */
  private async respawn(slot: Slot, cause: string): Promise<void> {
    const delays = this.opts.respawnBackoffMs ?? RESPAWN_BACKOFF_MS;
    const log = this.opts.log;
    log?.("warn", "engine worker crashed", { cause, willRetry: delays.length > 0 });
    slot.respawning = true;
    for (const [i, delay] of delays.entries()) {
      await new Promise((r) => setTimeout(r, delay));
      if (this.closing) break;
      try {
        await this.spawn(slot);
        log?.("warn", "engine worker respawned", { attempt: i + 1 });
        slot.respawning = false;
        return;
      } catch (err) {
        log?.("warn", "engine worker respawn failed", { attempt: i + 1, of: delays.length, error: err instanceof Error ? err.message : String(err) });
      }
    }
    slot.respawning = false;
    if (this.closing || this.slots.some((s) => s.state !== "dead" || s.respawning)) return;
    log?.("error", "engine has no running worker and gave up respawning");
    for (const job of this.queue.splice(0)) this.settle(job, () => job.reject(new EngineUnavailableError("no synthesis worker is running")));
  }

  /** Starts a worker for the slot and resolves once it is warm. */
  private spawn(slot: Slot): Promise<void> {
    return new Promise((resolve, reject) => {
      const worker = this.opts.makeWorker?.() ?? new Worker(WORKER_URL);
      slot.worker = worker;
      slot.state = "starting";
      let ready = false;
      let dead = false;
      const die = (cause: string) => {
        if (dead) return;
        dead = true;
        slot.state = "dead";
        const job = slot.job;
        slot.job = undefined;
        if (job) this.settle(job, () => job.reject(new Error(`synth failed: worker crashed (voice=${job.req.voice}, lang=${job.req.lang}): ${cause}`)));
        worker.terminate();
        if (!ready) reject(new Error(`engine worker failed to start: ${cause}`));
        else if (!this.closing) void this.respawn(slot, cause);
        this.releaseDrain();
      };
      worker.onerror = (e) => die(e.message || "worker error");
      worker.addEventListener("close", () => die("worker exited"));
      worker.onmessage = (e: MessageEvent<WorkerOut>) => {
        const msg = e.data;
        if (msg.type === "ready") {
          ready = true;
          this.sampleRate = msg.sampleRate;
          slot.state = "idle";
          resolve();
          this.dispatch();
        } else if (msg.type === "initError") {
          die(msg.message);
        } else {
          const job = slot.job;
          slot.job = undefined;
          slot.state = "idle";
          if (job) {
            if (msg.type === "done") this.settle(job, () => job.resolve(msg.pcm));
            else if (msg.type === "cancelled") this.settle(job, () => job.reject(abortError())); // already settled when the caller gave up
            else this.settle(job, () => job.reject(new Error(`synth failed (voice=${job.req.voice}, lang=${job.req.lang}): ${msg.message}`)));
          }
          this.dispatch();
          this.releaseDrain();
        }
      };
      worker.postMessage({ type: "init", modelDir: this.opts.modelDir, threads: this.opts.threads } satisfies WorkerIn);
    });
  }
}

function abortError(): DOMException {
  return new DOMException("synth aborted", "AbortError");
}
