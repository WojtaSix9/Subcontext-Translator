export type ProviderErrorKind =
  | "model-not-found"
  | "rate-limit"
  | "quota-exhausted"
  | "overloaded"
  | "timeout"
  | "bad-response"
  | "other";

export class ProviderError extends Error {
  constructor(
    public kind: ProviderErrorKind,
    message: string,
    public retryAfterMs?: number,
    public status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Wyciąga zalecane opóźnienie z komunikatu błędu Google (RetryInfo / "retry in Ns"). */
export function parseRetryDelayMs(message: string): number | undefined {
  const m =
    /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message) ?? /retry in (\d+(?:\.\d+)?)\s*s/i.exec(message);
  return m ? Math.ceil(Number(m[1]) * 1000) : undefined;
}
