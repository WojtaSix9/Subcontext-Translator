export type ProviderErrorKind =
  | "model-not-found"
  | "rate-limit"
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
