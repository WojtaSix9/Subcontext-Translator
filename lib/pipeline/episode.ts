import type { Usage } from "../llm/provider";
import type { SeriesContext } from "../llm/schemas";
import type { SrtEntry } from "../srt";
import { DEFAULT_BUDGET, makeBudgetBatches, toModelEntries, type BatchBudget } from "./batch";
import { translateWithRepair, type RepairOptions, type RepairStats, type TranslateFn } from "./repair";

export type EntryStatus = "pending" | "ok" | "untranslated" | "failed";

export interface ResultEntry {
  text: string;
  status: EntryStatus;
  reason?: string;
}

export interface FailedBatch {
  from: number;
  to: number;
  kind: string;
  message: string;
}

export interface EpisodeStats {
  calls: number;
  validationRetries: number;
  splits: number;
  backoffWaits: number;
  usage: Usage;
  notices: string[];
}

/** Błędy, po których dalsze wywołania nie mają sensu (np. wyczerpany dzienny limit). */
export const FATAL_KINDS = new Set(["quota-exhausted"]);

export interface EpisodeResult {
  /** Ustawione, gdy odcinek przerwano z powodu błędu krytycznego; reszta paczek zostaje `pending`. */
  fatal?: { kind: string; message: string };
  /** Wyniki po pozycjach wpisów (0..n-1). */
  entries: ResultEntry[];
  failedBatches: FailedBatch[];
  cancelled: boolean;
  stats: EpisodeStats;
}

export interface EpisodeProgress {
  doneEntries: number;
  totalEntries: number;
  batchIndex: number;
  totalBatches: number;
}

export interface TranslateEpisodeOptions {
  translate: TranslateFn;
  targetLanguage: string;
  /** Zamrożony kontekst serii (glosariusz, streszczenia, wskazówki użytkownika). */
  context: SeriesContext;
  /** Limity paczki (wpisy i znaki); domyślnie DEFAULT_BUDGET. */
  budget?: Partial<BatchBudget>;
  contextBefore: number;
  contextAfter: number;
  repair?: Partial<RepairOptions>;
  signal?: AbortSignal;
  onProgress?: (p: EpisodeProgress) => void;
  /** Wołane po każdej paczce z kopią wyniku częściowego (zapis postępu w przeglądarce). */
  onCheckpoint?: (r: EpisodeResult) => void;
  /** Poprzedni wynik: paczki w całości gotowe są pomijane (ponowienie nieudanych). */
  previous?: EpisodeResult;
}

export const EPISODE_DEFAULTS = { contextBefore: 5, contextAfter: 3 } as const;

export function emptyStats(): EpisodeStats {
  return { calls: 0, validationRetries: 0, splits: 0, backoffWaits: 0, usage: {}, notices: [] };
}

export function addStats(a: EpisodeStats, b: RepairStats | EpisodeStats): EpisodeStats {
  return {
    calls: a.calls + b.calls,
    validationRetries: a.validationRetries + b.validationRetries,
    splits: a.splits + b.splits,
    backoffWaits: a.backoffWaits + b.backoffWaits,
    usage: {
      inputTokens: (a.usage.inputTokens ?? 0) + (b.usage.inputTokens ?? 0),
      outputTokens: (a.usage.outputTokens ?? 0) + (b.usage.outputTokens ?? 0),
      thoughtTokens: (a.usage.thoughtTokens ?? 0) + (b.usage.thoughtTokens ?? 0),
    },
    notices: [...new Set([...a.notices, ...b.notices])],
  };
}

const sourceOf = (e: SrtEntry) => e.lines.join("\n");

/**
 * Tłumaczy jeden odcinek paczkami SEKWENCYJNIE (okno kroczące): każda paczka dostaje
 * jako kontekst tylko do odczytu poprzednie wpisy (oryginał + tłumaczenie) i następne (oryginał).
 * Błąd transportu po wyczerpaniu backoffu nie przerywa odcinka: paczka trafia do `failedBatches`.
 */
export async function translateEpisode(entries: SrtEntry[], o: TranslateEpisodeOptions): Promise<EpisodeResult> {
  const n = entries.length;
  const results: ResultEntry[] = Array.from({ length: n }, (_, i) => o.previous?.entries[i] ?? { text: "", status: "pending" });
  let stats = o.previous ? { ...o.previous.stats } : emptyStats();
  const failedBatches: FailedBatch[] = [];
  let cancelled = false;
  let fatal: EpisodeResult["fatal"];

  const batches = makeBudgetBatches(entries, { ...DEFAULT_BUDGET, ...o.budget });
  const isFinal = (s: EntryStatus) => s === "ok" || s === "untranslated";
  const done = () => results.filter((r) => isFinal(r.status)).length;
  const snapshot = (): EpisodeResult => ({
    entries: results.map((r) => ({ ...r })),
    failedBatches: [...failedBatches],
    cancelled,
    stats,
    ...(fatal ? { fatal } : {}),
  });

  for (let b = 0; b < batches.length; b++) {
    const slice = batches[b]!;
    if (o.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (results.slice(slice.from, slice.to).every((r) => isFinal(r.status))) {
      o.onProgress?.({ doneEntries: done(), totalEntries: n, batchIndex: b, totalBatches: batches.length });
      continue;
    }

    const bStart = Math.max(0, slice.from - o.contextBefore);
    const before = entries.slice(bStart, slice.from).map((e, k) => {
      const r = results[bStart + k]!;
      return { id: bStart + k, source: sourceOf(e), translation: r.status === "ok" ? r.text : undefined };
    });
    const after = entries
      .slice(slice.to, slice.to + o.contextAfter)
      .map((e, k) => ({ id: slice.to + k, source: sourceOf(e) }));

    try {
      const r = await translateWithRepair(
        o.translate,
        { targetLanguage: o.targetLanguage, entries: toModelEntries(entries, slice), before, after, context: o.context },
        o.repair,
      );
      for (const e of r.entries) {
        results[e.id] = { text: e.text, status: e.status, reason: e.reason };
      }
      stats = addStats(stats, r.stats);
    } catch (e) {
      if (o.signal?.aborted) {
        cancelled = true;
        break;
      }
      const err = e as { kind?: string; message?: string };
      failedBatches.push({ from: slice.from, to: slice.to, kind: err.kind ?? "other", message: err.message ?? String(e) });
      for (let i = slice.from; i < slice.to; i++) {
        results[i] = { text: sourceOf(entries[i]!), status: "failed", reason: err.message };
      }
      if (err.kind && FATAL_KINDS.has(err.kind)) {
        fatal = { kind: err.kind, message: err.message ?? "" };
        o.onProgress?.({ doneEntries: done(), totalEntries: n, batchIndex: b, totalBatches: batches.length });
        o.onCheckpoint?.(snapshot());
        break;
      }
    }
    o.onProgress?.({ doneEntries: done(), totalEntries: n, batchIndex: b, totalBatches: batches.length });
    o.onCheckpoint?.(snapshot());
  }

  return { entries: results, failedBatches, cancelled, stats, ...(fatal ? { fatal } : {}) };
}
