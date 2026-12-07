import { ProviderError, type ProviderErrorKind } from "../llm/errors";
import type { ExtractGlossaryResult, TranslateBatchResult } from "../llm/provider";
import type { ExtractFn } from "./glossary";
import type { TranslateFn } from "./repair";

export interface HttpClientOptions {
  baseUrl?: string;
  /** Klucz API Gemini podany przez użytkownika (nagłówek `x-gemini-key`); nigdzie go nie zapisujemy. */
  apiKey?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

function kindFromStatus(status: number): ProviderErrorKind {
  if (status === 429) return "rate-limit";
  if (status === 503) return "overloaded";
  if (status === 504) return "timeout";
  return "other";
}

async function post<T>(path: string, body: unknown, o: HttpClientOptions): Promise<T> {
  const f = o.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(`${o.baseUrl ?? ""}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(o.apiKey ? { "x-gemini-key": o.apiKey } : {}) },
      body: JSON.stringify(body),
      signal: o.signal,
    });
  } catch (e) {
    if (o.signal?.aborted) throw e;
    // Błąd sieci: traktujemy jak przejściowy (backoff go ponowi).
    throw new ProviderError("timeout", "Błąd połączenia z serwerem.");
  }
  if (res.ok) return (await res.json()) as T;

  let data: { error?: string; kind?: ProviderErrorKind; retryAfterMs?: number } = {};
  try {
    data = await res.json();
  } catch {
    /* brak JSON */
  }
  const header = Number(res.headers.get("retry-after"));
  const retryAfterMs = data.retryAfterMs ?? (Number.isFinite(header) && header > 0 ? header * 1000 : undefined);
  throw new ProviderError(data.kind ?? kindFromStatus(res.status), data.error ?? `HTTP ${res.status}`, retryAfterMs, res.status);
}

/** Adapter przeglądarkowy: ta sama sygnatura co `provider.translateBatch`, przez /api/translate. */
export function createHttpTranslate(o: HttpClientOptions = {}): TranslateFn {
  return (req) => post<TranslateBatchResult>("/api/translate", req, o);
}

export function createHttpExtract(o: HttpClientOptions = {}): ExtractFn {
  return (input) =>
    post<ExtractGlossaryResult>(
      "/api/glossary",
      { targetLanguage: input.targetLanguage, context: input.context, episodes: input.episodes },
      o,
    );
}
