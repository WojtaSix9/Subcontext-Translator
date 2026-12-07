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
