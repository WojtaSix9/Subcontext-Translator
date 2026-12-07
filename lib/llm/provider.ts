import type { Glossary, SeriesContext, TranslateRequest } from "./schemas";

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
}

export interface TranslateBatchResult {
  entries: { id: number; text: string }[];
  usage: Usage;
  /** Model, który faktycznie odpowiedział (może być fallbackiem). */
  model: string;
  /** Ostrzeżenie dla UI, np. użycie modelu zapasowego. */
  notice?: string;
}

export interface ExtractGlossaryInput {
  targetLanguage: string;
  context: SeriesContext;
  episodes: { episode: string; text: string }[];
}

export interface ExtractGlossaryResult {
  glossary: Glossary;
  usage: Usage;
  model: string;
  notice?: string;
}

/** Jedyny punkt styku reszty aplikacji z modelem. Wymiana dostawcy = nowa implementacja. */
export interface TranslateProvider {
  translateBatch(input: TranslateRequest): Promise<TranslateBatchResult>;
  extractGlossary(input: ExtractGlossaryInput): Promise<ExtractGlossaryResult>;
}
