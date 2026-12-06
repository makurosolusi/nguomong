import { ApiError } from "./errors";

export const RATE_LIMIT_BURST = 30;
export const RATE_LIMIT_REFILL_PER_SEC = 1;
const PRUNE_AT = 10_000;

interface Bucket { tokens: number; at: number }

/** In-memory token bucket per id. Single process only (ponytail: swap for a shared store when running several instances). */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly burst = RATE_LIMIT_BURST,
    private readonly refillPerSec = RATE_LIMIT_REFILL_PER_SEC,
    private readonly now: () => number = Date.now,
  ) {}

  /** Takes one token, or returns the seconds to wait. */
  take(id: string): { ok: true } | { ok: false; retryAfterSec: number } {
    const t = this.now();
    const b = this.buckets.get(id) ?? { tokens: this.burst, at: t };
    b.tokens = Math.min(this.burst, b.tokens + ((t - b.at) / 1000) * this.refillPerSec);
    b.at = t;
    this.buckets.set(id, b);
    if (this.buckets.size > PRUNE_AT) this.prune(t);
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return { ok: true };
    }
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((1 - b.tokens) / this.refillPerSec)) };
  }

  /** Throws ApiError 429 when any of the buckets (key, IP) is empty. */
  check(ids: string[]): void {
    for (const id of ids) {
      const r = this.take(id);
      if (!r.ok) throw ApiError.rateLimited(r.retryAfterSec);
    }
  }

  private prune(t: number): void {
    for (const [id, b] of this.buckets) if (t - b.at > (this.burst / this.refillPerSec) * 1000) this.buckets.delete(id);
  }
}
