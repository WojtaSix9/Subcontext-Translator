export interface BackoffOptions {
  /** Maksymalna liczba prób (łącznie z pierwszą). */
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
}

export const DEFAULT_BACKOFF: BackoffOptions = {
  // Czekanie łącznie ok. 2,5 min (2+4+8+16+30+30+30 s): przeciążenia modelu (503) potrafią trwać długo,
  // a model zapasowy nie jest przy 503 używany (darmowy plan ma tam mały dzienny limit).
  maxAttempts: 8,
  baseDelayMs: 2000,
  maxDelayMs: 30_000,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  random: Math.random,
};

export interface Retryable {
  retryable: boolean;
  retryAfterMs?: number;
}

/**
 * Exponential backoff z jitterem. Jeśli błąd niesie `retryAfterMs` (Retry-After),
 * czekamy co najmniej tyle. Błędy nieretryowalne lecą od razu.
 */
export async function withBackoff<T>(
  fn: () => Promise<T>,
  classify: (e: unknown) => Retryable,
  opts: Partial<BackoffOptions> = {},
  onRetry?: (attempt: number, delayMs: number, e: unknown) => void,
): Promise<T> {
  const o = { ...DEFAULT_BACKOFF, ...opts };
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const c = classify(e);
      if (!c.retryable || attempt >= o.maxAttempts) throw e;
      const exp = Math.min(o.maxDelayMs, o.baseDelayMs * 2 ** (attempt - 1));
      const jittered = exp * (0.5 + o.random() * 0.5);
      const delay = Math.min(o.maxDelayMs, Math.max(jittered, c.retryAfterMs ?? 0));
      onRetry?.(attempt, delay, e);
      await o.sleep(delay);
    }
  }
}
