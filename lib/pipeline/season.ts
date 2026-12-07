import type { Glossary, SeriesContext } from "../llm/schemas";
import type { SrtEntry } from "../srt";
import type { BatchBudget } from "./batch";
import { EPISODE_DEFAULTS, translateEpisode, type EpisodeProgress, type EpisodeResult } from "./episode";
import { runPool } from "./pool";
import type { RepairOptions, TranslateFn } from "./repair";

export interface SeasonEpisode {
  /** Etykieta używana też w streszczeniach glosariusza (`episode_summaries[].episode`). */
  id: string;
  entries: SrtEntry[];
}

export interface UserContext {
  title?: string;
  tone?: string;
  defaultAddressForm?: string;
  notes?: string;
}

export interface TranslateSeasonOptions {
  translate: TranslateFn;
  targetLanguage: string;
  user: UserContext;
  /** Zatwierdzony (zamrożony) glosariusz. */
  glossary: Readonly<Glossary>;
  concurrency: number;
  budget?: Partial<BatchBudget>;
  repair?: Partial<RepairOptions>;
  signal?: AbortSignal;
  onProgress?: (episodeId: string, p: EpisodeProgress) => void;
  /** Wynik częściowy odcinka po każdej paczce (do zapisu postępu). */
  onCheckpoint?: (episodeId: string, r: EpisodeResult) => void;
  /** Wyniki z poprzedniego przebiegu (ponowienie): ukończone paczki są pomijane. */
  previous?: Map<string, EpisodeResult>;
  /** Tylko te odcinki (np. ponowienie jednego odcinka). */
  only?: Set<string>;
}

// Limity zgodne ze schematem żądania (SeriesContextSchema).
const MAX_CHARACTERS = 100;
const MAX_TERMS = 500;

/** Kontekst serii dla odcinka: zamrożony glosariusz + streszczenie POPRZEDNIEGO odcinka. */
export function contextFor(
  index: number,
  episodes: SeasonEpisode[],
  user: UserContext,
  glossary: Readonly<Glossary>,
): SeriesContext {
  const prev = index > 0 ? episodes[index - 1]!.id : undefined;
  const prevSummary = prev
    ? glossary.episode_summaries.find((s) => s.episode.trim().toLowerCase() === prev.trim().toLowerCase())?.summary
    : undefined;
  return {
    ...user,
    seriesSummary: glossary.series_summary || undefined,
    previousEpisodeSummary: prevSummary || undefined,
    characters: glossary.characters.slice(0, MAX_CHARACTERS).map((c) => ({ ...c })),
    terms: glossary.terms.slice(0, MAX_TERMS).map((t) => ({ ...t })),
  };
}

/**
 * Odcinki równolegle (domyślnie 3 naraz) dzięki zamrożonemu glosariuszowi;
 * w obrębie odcinka paczki idą sekwencyjnie.
 */
export async function translateSeason(
  episodes: SeasonEpisode[],
  o: TranslateSeasonOptions,
): Promise<Map<string, EpisodeResult>> {
  const out = new Map<string, EpisodeResult>();
  // Błąd krytyczny w jednym odcinku (np. limit dzienny) zatrzymuje pozostałe po bieżącej paczce.
  const stop = new AbortController();
  if (o.signal) {
    if (o.signal.aborted) stop.abort();
    else o.signal.addEventListener("abort", () => stop.abort(), { once: true });
  }
  const targets = episodes.map((e, i) => ({ e, i })).filter(({ e }) => !o.only || o.only.has(e.id));
  await runPool(targets, o.concurrency, async ({ e, i }) => {
    const result = await translateEpisode(e.entries, {
      translate: o.translate,
      targetLanguage: o.targetLanguage,
      context: contextFor(i, episodes, o.user, o.glossary),
      budget: o.budget,
      contextBefore: EPISODE_DEFAULTS.contextBefore,
      contextAfter: EPISODE_DEFAULTS.contextAfter,
      repair: o.repair,
      signal: stop.signal,
      onProgress: (p) => o.onProgress?.(e.id, p),
      onCheckpoint: (r) => o.onCheckpoint?.(e.id, r),
      previous: o.previous?.get(e.id),
    });
    out.set(e.id, result);
    if (result.fatal) stop.abort();
  });
  return out;
}
