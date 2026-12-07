import { ApiError, GoogleGenAI } from "@google/genai";
import { settingsFor, type LlmConfig, type ModelSettings } from "./config";
import { ProviderError, parseRetryDelayMs, type ProviderErrorKind } from "./errors";
import { glossarySystemPrompt, glossaryUserPrompt, translateSystemPrompt, translateUserPrompt } from "./prompts";
import type {
  ExtractGlossaryInput,
  ExtractGlossaryResult,
  TranslateBatchResult,
  TranslateProvider,
  Usage,
} from "./provider";
import {
  GlossarySchema,
  TranslateResponseSchema,
  toResponseJsonSchema,
  type TranslateRequest,
} from "./schemas";

/**
 * Przy tych błędach próbujemy modelu zapasowego. Chwilowe 429 i 503 nie: pomaga ponawianie
 * (backoff po stronie klienta) do modelu głównego. Zapasowy model ma często mały dzienny limit
 * na darmowym planie, więc nie wolno go spalać przy każdym przejściowym 503.
 */
const FALLBACK_KINDS = new Set<ProviderErrorKind>(["model-not-found", "timeout", "quota-exhausted"]);

const QUOTA_WAIT_LIMIT_MS = 120_000;

const GLOSSARY_OVERRIDES: Partial<ModelSettings> = { maxOutputTokens: 32768, requestTimeoutMs: 180_000 };

/** Jedyny plik, który zna SDK Gemini. */
export class GeminiProvider implements TranslateProvider {
  private ai: GoogleGenAI;

  constructor(private config: LlmConfig) {
    this.ai = new GoogleGenAI({ apiKey: config.apiKey });
  }

  async translateBatch(input: TranslateRequest): Promise<TranslateBatchResult> {
    const system = translateSystemPrompt(input.targetLanguage);
    const user = translateUserPrompt(input);
    const schema = toResponseJsonSchema(TranslateResponseSchema);

    const { text, usage, model, notice } = await this.generate(system, user, schema);
    let parsed;
    try {
      parsed = TranslateResponseSchema.parse(JSON.parse(text));
    } catch {
      throw new ProviderError("bad-response", "Model zwrócił JSON niezgodny ze schematem.");
    }
    return { entries: parsed.entries, usage, model, notice };
  }

  async extractGlossary(input: ExtractGlossaryInput): Promise<ExtractGlossaryResult> {
    const system = glossarySystemPrompt(input.targetLanguage);
    const user = glossaryUserPrompt({ context: input.context, episodes: input.episodes });
    const schema = toResponseJsonSchema(GlossarySchema);
    // Glosariusz ma dłuższe wejście i wyjście niż paczka tłumaczeń.
    const { text, usage, model, notice } = await this.generate(system, user, schema, GLOSSARY_OVERRIDES);
    let glossary;
    try {
      glossary = GlossarySchema.parse(JSON.parse(text));
    } catch {
      throw new ProviderError("bad-response", "Model zwrócił glosariusz niezgodny ze schematem.");
    }
    return { glossary, usage, model, notice };
  }

  /** Wywołanie z automatycznym przejściem na model zapasowy przy "model not found". */
  private async generate(system: string, user: string, schema: Record<string, unknown>, overrides?: Partial<ModelSettings>) {
    try {
      return { ...(await this.call(this.config.model, system, user, schema, overrides)), notice: undefined as string | undefined };
    } catch (e) {
      const err = toProviderError(e);
      if (FALLBACK_KINDS.has(err.kind) && this.config.fallbackModel) {
        console.warn(`[llm] Model ${this.config.model} niedostępny (${err.kind}), używam ${this.config.fallbackModel}.`);
        const r = await this.call(this.config.fallbackModel, system, user, schema, overrides).catch((e2) => {
          const second = toProviderError(e2);
          // Pokazujemy oba błędy: model główny też zawiódł, to nie jest tylko wina zapasowego.
          throw new ProviderError(
            second.kind,
            `${second.message} [model główny ${this.config.model}: ${err.kind}]`,
            second.retryAfterMs,
            second.status,
          );
        });
        return {
          ...r,
          notice: `Model ${this.config.model} jest niedostępny (${err.kind}), użyto modelu zapasowego ${this.config.fallbackModel}.`,
        };
      }
      throw err;
    }
  }

  private async call(model: string, system: string, user: string, schema: Record<string, unknown>, overrides?: Partial<ModelSettings>) {
    const s = { ...settingsFor(model), ...overrides };
    let res;
    try {
      res = await this.ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: user }] }],
        config: {
          systemInstruction: system,
          temperature: s.temperature,
          maxOutputTokens: s.maxOutputTokens,
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          ...(s.thinkingLevel ? { thinkingConfig: { thinkingLevel: s.thinkingLevel as never } } : {}),
          httpOptions: { timeout: s.requestTimeoutMs },
        },
      });
    } catch (e) {
      throw toProviderError(e);
    }
    const text = res.text;
    if (!text) throw new ProviderError("bad-response", "Pusta odpowiedź modelu.");
    const u = res.usageMetadata;
    const usage: Usage = {
      inputTokens: u?.promptTokenCount,
      outputTokens: u?.candidatesTokenCount,
      thoughtTokens: u?.thoughtsTokenCount,
    };
    return { text, usage, model };
  }
}

/** Wyciąga z komunikatu Google: który limit i dla jakiego modelu (bez treści użytkownika). */
function quotaDetail(message: string): string {
  const limit = /limit:\s*(\d+)/.exec(message)?.[1];
  const model = /model:\s*([\w.\-]+)/.exec(message)?.[1] ?? /"model"\s*:\s*"([\w.\-]+)"/.exec(message)?.[1];
  const id = /"quotaId"\s*:\s*"([^"]+)"/.exec(message)?.[1];
  const parts = [model && `model ${model}`, limit && `limit ${limit}`, id].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

export function toProviderError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof ApiError) {
    const status = e.status;
    if (status === 404) return new ProviderError("model-not-found", e.message, undefined, status);
    if (status === 429) {
      const delay = parseRetryDelayMs(e.message);
      // Dzienny limit (np. darmowy plan) lub zalecane czekanie > 2 min: ponawianie nie ma sensu.
      if (/PerDay/i.test(e.message) || (delay !== undefined && delay > QUOTA_WAIT_LIMIT_MS)) {
        return new ProviderError(
          "quota-exhausted",
          `Wyczerpany dzienny limit zapytań do API Gemini (np. darmowy plan).${quotaDetail(e.message)} Włącz płatny plan lub poczekaj na reset limitu.`,
          delay,
          status,
        );
      }
      return new ProviderError("rate-limit", e.message, delay, status);
    }
    if (status === 500 || status === 503 || status === 504)
      return new ProviderError("overloaded", e.message, undefined, status);
    return new ProviderError("other", e.message, undefined, status);
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/timeout|timed out|abort/i.test(msg)) return new ProviderError("timeout", msg);
  return new ProviderError("other", msg);
}
