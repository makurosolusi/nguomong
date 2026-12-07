// Test-only helpers: a controllable fake engine and an app factory with injected deps.
import { createApp } from "./app";
import type { AuthLookup } from "./auth/principal";
import { migrate, openDb, schema, type AppDb } from "./db";
import { RateLimiter } from "./http/rate-limit";
import { createLogger } from "./logger";
import type { SynthRequest } from "./tts/engine";
import type { SpeechEngine } from "./tts/service";
import { ServiceState } from "./tts/service/state";
import { UsageBuffer } from "./usage";

export const FAKE_RATE = 44100;
const CHUNK_SAMPLES = 4410; // 100 ms

export function tone(samples = CHUNK_SAMPLES): Float32Array {
  return Float32Array.from({ length: samples }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / FAKE_RATE));
}

interface Call {
  req: SynthRequest;
  signal?: AbortSignal;
  resolve(pcm?: Float32Array): void;
  reject(err: Error): void;
}

/** Fake engine. Default: every synth resolves at once. `manual`: calls wait for `release()`. */
export class FakeEngine implements SpeechEngine {
  readonly sampleRate = FAKE_RATE;
  readonly calls: Call[] = [];
  aborted = 0;
  failWith?: Error;
  statsOverride?: { workers: number; warm: number; queued: number; active: number };

  constructor(private readonly manual = false) {}

  synth(req: SynthRequest, signal?: AbortSignal): Promise<Float32Array> {
    if (this.failWith) return Promise.reject(this.failWith);
    return new Promise((resolve, reject) => {
      let settled = false;
      const call: Call = {
        req, signal,
        resolve: (pcm) => ((settled = true), resolve(pcm ?? tone())),
        reject: (e) => ((settled = true), reject(e)),
      };
      signal?.addEventListener("abort", () => {
        if (settled) return;
        settled = true;
        this.aborted++;
        reject(new DOMException("synth aborted", "AbortError"));
      }, { once: true });
      this.calls.push(call);
      if (!this.manual) call.resolve();
    });
  }

  /** Resolves call number `i` (manual mode). */
  release(i: number): void {
    this.calls[i]?.resolve();
  }

  stats() {
    return this.statsOverride ?? { workers: 1, warm: 1, queued: 0, active: 0 };
  }
}

/** Fake `AuthLookup`: user keys and session cookies are looked up in plain maps. */
export class FakeAuth implements AuthLookup {
  keys = new Map<string, Awaited<ReturnType<AuthLookup["verifyApiKey"]>>>();
  /** cookie header value -> session */
  sessions = new Map<string, { userId: string; role: string; banned: boolean; pending?: boolean }>();

  async verifyApiKey(key: string) {
    return this.keys.get(key) ?? null;
  }
  async sessionFromRequest(req: Request) {
    return this.sessions.get(req.headers.get("cookie") ?? "") ?? null;
  }
}

/** In-memory migrated database with the given user ids inserted (`api_usage_daily.user_id` is a foreign key). */
export function tempDb(userIds: string[] = []): AppDb {
  const db = openDb(":memory:");
  migrate(db);
  for (const id of userIds) db.insert(schema.user).values({ id, name: id, email: `${id}@example.test` }).run();
  return db;
}

export interface TestAppOptions {
  /** Defaults to "development" (keyless loopback allowed); set "production" to test D16. */
  nodeEnv?: "development" | "production" | "test";
  auth?: AuthLookup;
  usage?: UsageBuffer;
  keys?: string[];
  ip?: string;
  trustProxy?: boolean;
  engine?: FakeEngine | null;
  limiter?: RateLimiter;
}

export function createTestApp(opts: TestAppOptions = {}) {
  const logs: string[] = [];
  const logger = createLogger({ level: "debug", format: "json", write: (l) => logs.push(l) });
  const state = new ServiceState();
  const engine = opts.engine === undefined ? new FakeEngine() : opts.engine;
  if (engine) {
    state.engine = engine;
    state.engineState = "ready";
    state.setAssets({ ready: true, bytesDone: 10, bytesTotal: 10, bytesPerSec: 0, etaSec: null, state: "ready" });
  }
  const config = {
    ttsApiKeys: opts.keys ?? [], nodeEnv: opts.nodeEnv ?? ("development" as const), trustProxy: opts.trustProxy ?? false, defaultTtsLang: "id", ttsDefaultSteps: 8,
    ttsVoiceAliases: { alloy: "F1", echo: "M1" } as Record<string, string>,
  };
  // A plugin sets the optional context members the wire step sets in main.ts.
  const attach = (_app: unknown, ctx: { auth?: AuthLookup; usage?: UsageBuffer }) => void Object.assign(ctx, { auth: opts.auth, usage: opts.usage });
  const app = createApp({ config, state, logger, limiter: opts.limiter, socketIp: () => opts.ip ?? "127.0.0.1", plugins: [attach] });
  const call = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init));
  const speech = (body: unknown, headers: Record<string, string> = {}) =>
    call("/v1/audio/speech", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { app, state, engine, logs, call, speech };
}

export const VALID = { model: "tts-1", input: "Halo dunia.", voice: "alloy" };
