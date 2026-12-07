/**
 * Prosty limiter okna czasowego w pamięci procesu (bez zależności i bez bazy).
 * Na funkcjach serverless działa per instancja, więc to ochrona "best effort" przed
 * zalewaniem trasy, nie twarda gwarancja.
 */
export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  now?: () => number;
}

export function createRateLimiter({ limit, windowMs, now = Date.now }: RateLimitOptions) {
  const hits = new Map<string, number[]>();
  return {
    /** Zwraca 0, gdy żądanie wolno przepuścić, albo liczbę ms do ponowienia. */
    check(key: string): number {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return windowMs - (t - recent[0]!);
      }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 5000) for (const [k, v] of hits) if (v.every((x) => t - x >= windowMs)) hits.delete(k);
      return 0;
    },
  };
}

export function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "unknown";
}
