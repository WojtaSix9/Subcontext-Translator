import type { SrtEntry } from "../srt";

/** Do modelu idą wyłącznie id + tekst. Timecody nigdy. */
export function entryText(e: SrtEntry): string {
  return e.lines.join("\n");
}

export interface BatchSlice {
  /** Indeksy (pozycje w tablicy wpisów) tłumaczonych wpisów. */
  from: number;
  to: number; // wyłącznie
}

export function makeBatches(total: number, size: number): BatchSlice[] {
  if (size < 1) throw new Error("Rozmiar paczki musi być >= 1.");
  const out: BatchSlice[] = [];
  for (let from = 0; from < total; from += size) out.push({ from, to: Math.min(from + size, total) });
  return out;
}

/**
 * Id przekazywane modelowi to POZYCJE wpisów (0..n-1), a nie numery z pliku:
 * numery bywają zduplikowane lub brakujące, a pozycja jest zawsze unikalna.
 */
export function toModelEntries(entries: SrtEntry[], slice: BatchSlice) {
  return entries.slice(slice.from, slice.to).map((e, i) => ({ id: slice.from + i, text: entryText(e) }));
}

export interface BatchBudget {
  /** Maksymalna liczba wpisów w paczce. */
  maxEntries: number;
  /** Maksymalna liczba znaków źródła w paczce (przybliża rozmiar wejścia i wyjścia). */
  maxChars: number;
}

/** Domyślnie duże paczki: mniej zapytań (limity RPD), a model widzi więcej kontekstu naraz. */
export const DEFAULT_BUDGET: BatchBudget = { maxEntries: 200, maxChars: 16_000 };

/**
 * Paczki ograniczone liczbą wpisów ORAZ rozmiarem tekstu, co nastąpi pierwsze.
 * Zawsze co najmniej jeden wpis w paczce; wpisy nie są przestawiane.
 */
export function makeBudgetBatches(entries: SrtEntry[], budget: BatchBudget = DEFAULT_BUDGET): BatchSlice[] {
  const out: BatchSlice[] = [];
  let from = 0;
  let chars = 0;
  for (let i = 0; i < entries.length; i++) {
    const len = entryText(entries[i]!).length + 1;
    const count = i - from;
    if (count > 0 && (count >= budget.maxEntries || chars + len > budget.maxChars)) {
      out.push({ from, to: i });
      from = i;
      chars = 0;
    }
    chars += len;
  }
  if (entries.length > from) out.push({ from, to: entries.length });
  return out;
}
