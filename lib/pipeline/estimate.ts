import type { SrtEntry } from "../srt";
import { DEFAULT_BUDGET, makeBudgetBatches, type BatchBudget } from "./batch";

export interface CallEstimate {
  /** Zapytania z tłumaczeniem, na odcinek (bez ponowień). */
  perEpisode: number[];
  total: number;
}

/** Minimalna liczba zapytań do API. Ponowienia i podziały dodają zwykle kilka procent; gdy model psuje strukturę, więcej. */
export function estimateCalls(episodes: SrtEntry[][], opts: { budget?: Partial<BatchBudget> } = {}): CallEstimate {
  const budget = { ...DEFAULT_BUDGET, ...opts.budget };
  const perEpisode = episodes.map((e) => makeBudgetBatches(e, budget).length);
  return { perEpisode, total: perEpisode.reduce((a, b) => a + b, 0) };
}
