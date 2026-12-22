/** In-memory sliding-window limiter (per process). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = Date.now();

  /** Records a hit and returns false when the key exceeded `limit` within `windowMs`. */
  take(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    this.sweep(now);
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }

  count(key: string, windowMs: number, now = Date.now()): number {
    return (this.hits.get(key) ?? []).filter((t) => now - t < windowMs).length;
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, list] of this.hits) if (list.every((t) => now - t > 3_600_000)) this.hits.delete(key);
  }
}
