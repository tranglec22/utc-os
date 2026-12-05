/**
 * In-memory failed-login limiter. Good enough for one server process.
 * A multi-instance deployment would need a shared store; that is noted in FEATURE-STATUS.
 */

export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_MS = 15 * 60 * 1000;

type Entry = { failures: number; windowStart: number; lockedUntil: number };

export class LoginRateLimiter {
  private entries = new Map<string, Entry>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;

  constructor(maxFailures = MAX_FAILURES, windowMs = WINDOW_MS, lockoutMs = LOCKOUT_MS) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.lockoutMs = lockoutMs;
  }

  /** Returns 0 when an attempt is allowed, otherwise milliseconds until the lockout ends. */
  retryAfterMs(key: string, now = Date.now()): number {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    if (entry.lockedUntil > now) return entry.lockedUntil - now;
    if (now - entry.windowStart > this.windowMs) this.entries.delete(key);
    return 0;
  }

  recordFailure(key: string, now = Date.now()): void {
    let entry = this.entries.get(key);
    if (!entry || now - entry.windowStart > this.windowMs) {
      entry = { failures: 0, windowStart: now, lockedUntil: 0 };
    }
    entry.failures += 1;
    if (entry.failures >= this.maxFailures) entry.lockedUntil = now + this.lockoutMs;
    this.entries.set(key, entry);
    if (this.entries.size > 5000) this.prune(now);
  }

  recordSuccess(key: string): void {
    this.entries.delete(key);
  }

  private prune(now: number): void {
    for (const [key, entry] of this.entries) {
      if (entry.lockedUntil <= now && now - entry.windowStart > this.windowMs) this.entries.delete(key);
    }
  }
}
