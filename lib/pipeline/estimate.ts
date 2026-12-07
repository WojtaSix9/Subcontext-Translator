import type { SrtEntry } from "../srt";
import { DEFAULT_BUDGET, makeBudgetBatches, type BatchBudget } from "./batch";
import { episodeText, DEFAULT_GLOSSARY_OPTIONS } from "./glossary";

export interface CallEstimate {
  /** Zapytania z tłumaczeniem, na odcinek (bez ponowień). */
  perEpisode: number[];
  translate: number;
  glossary: number;
  total: number;
}

/**
 * Minimalna liczba zapytań do API. Ponowienia i podziały dodają zwykle kilka procent;
 * gdy model psuje strukturę, więcej. `glossary: "none"` = kontekst i glosariusz od użytkownika.
 */
export function estimateCalls(
  episodes: SrtEntry[][],
  opts: { budget?: Partial<BatchBudget>; glossary: "none" | "auto"; maxGlossaryChars?: number } = { glossary: "none" },
): CallEstimate {
  const budget = { ...DEFAULT_BUDGET, ...opts.budget };
  const perEpisode = episodes.map((e) => makeBudgetBatches(e, budget).length);
  const translate = perEpisode.reduce((a, b) => a + b, 0);

  let glossary = 0;
  if (opts.glossary === "auto") {
    const max = opts.maxGlossaryChars ?? DEFAULT_GLOSSARY_OPTIONS.maxCharsPerCall;
    const sizes = episodes.map((e) => episodeText(e).length);
    glossary = sizes.reduce((a, b) => a + b, 0) <= max ? 1 : sizes.reduce((a, s) => a + Math.max(1, Math.ceil(s / max)), 0);
  }
  return { perEpisode, translate, glossary, total: translate + glossary };
}
