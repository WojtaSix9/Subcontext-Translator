import { loadLlmConfig } from "./config";
import { GeminiProvider } from "./gemini";
import type { TranslateProvider } from "./provider";

export type { TranslateProvider } from "./provider";
export { ProviderError } from "./errors";

/** Fabryka dostawcy: jedyne miejsce wyboru implementacji. */
export function createProvider(apiKey: string): TranslateProvider {
  return new GeminiProvider(loadLlmConfig(apiKey));
}
