/**
 * Jedyne miejsce z ustawieniami zależnymi od modelu/generacji.
 * ID modeli pochodzą wyłącznie ze zmiennych środowiskowych.
 */
export interface LlmConfig {
  apiKey: string;
  model: string;
  fallbackModel?: string;
}

export type ThinkingLevel = "minimal" | "low" | "medium" | "high";

export interface ModelSettings {
  /** Poziom "thinking"; brak = parametr nie jest wysyłany (np. Gemma go nie obsługuje). */
  thinkingLevel?: ThinkingLevel;
  /** Twardy limit tokenów wyjścia (wliczając myślenie). */
  maxOutputTokens: number;
  temperature: number;
  /** Timeout pojedynczego wywołania modelu, ms. */
  requestTimeoutMs: number;
}

// Wg dokumentacji: gemini-3.8-flash nie wspiera "minimal" (błąd), 3.6 i lite tak.
// "low" działa wszędzie, więc to bezpieczna wartość domyślna.
const DEFAULTS: ModelSettings = {
  thinkingLevel: "low",
  maxOutputTokens: 16384,
  temperature: 0.3,
  requestTimeoutMs: 60_000,
};

// Dopasowanie po prefiksie ID modelu. Dłuższy czas dla modeli z wolniejszym wyjściem dodawaj tutaj.
const OVERRIDES: { prefix: string; settings: Partial<ModelSettings> }[] = [
  { prefix: "gemma", settings: { thinkingLevel: undefined } },
];

export function settingsFor(model: string): ModelSettings {
  const o = OVERRIDES.find((x) => model.startsWith(x.prefix));
  return o ? { ...DEFAULTS, ...o.settings } : { ...DEFAULTS };
}

export function loadLlmConfig(env: Record<string, string | undefined> = process.env): LlmConfig {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  if (!apiKey) throw new Error("Brak GEMINI_API_KEY w zmiennych środowiskowych.");
  if (!model) throw new Error("Brak GEMINI_MODEL w zmiennych środowiskowych.");
  const fallbackModel = env.GEMINI_MODEL_FALLBACK?.trim() || undefined;
  return { apiKey, model, fallbackModel };
}
