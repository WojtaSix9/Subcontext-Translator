import type { Glossary } from "../llm/schemas";
import { assembleEntries, reportEpisode } from "../pipeline/assemble";
import type { EpisodeResult } from "../pipeline/episode";
import type { UserContext } from "../pipeline/season";
import { mergeUserGlossary, parseUserGlossary } from "../pipeline/userGlossary";
import { serializeSrt } from "../srt";
import type { EntryWarning } from "../validate/warnings";
import type { LoadedEpisode } from "./files";

export interface GlossaryDraft {
  glossary: Glossary;
  /** Linie z glosariusza użytkownika, których nie udało się odczytać. */
  ignored: string[];
}

/** Notatka dla modelu zależna od opcji "zostaw nazwy własne". */
export function userContextWithOptions(user: UserContext, keepProperNames: boolean): UserContext {
  if (!keepProperNames) return user;
  const rule = "Keep proper names (people, places, brands) untranslated unless the glossary says otherwise.";
  return { ...user, notes: user.notes?.trim() ? `${user.notes.trim()}\n${rule}` : rule };
}

/**
 * Glosariusz z samych własnych pozycji użytkownika (bez wywołania modelu).
 * Każdy odcinek dostaje wiersz streszczenia, żeby kontekst serii miał stałą strukturę.
 */
export function buildUserGlossary(episodes: LoadedEpisode[], manualText: string): GlossaryDraft {
  const parsed = parseUserGlossary(manualText);
  const glossary = mergeUserGlossary(null, parsed);
  const known = new Set(glossary.episode_summaries.map((s) => s.episode.trim().toLowerCase()));
  for (const e of episodes) {
    if (!known.has(e.id.trim().toLowerCase())) glossary.episode_summaries.push({ episode: e.id, summary: "" });
  }
  return { glossary, ignored: parsed.ignored };
}

export interface EpisodeSummary {
  total: number;
  ok: number;
  untranslated: number;
  failed: number;
  pending: number;
  /** Wszystkie wpisy przetłumaczone. */
  complete: boolean;
}

export function summarizeEpisode(r: EpisodeResult | undefined, total: number): EpisodeSummary {
  const c = { ok: 0, untranslated: 0, failed: 0, pending: 0 };
  if (r) for (const e of r.entries) c[e.status]++;
  else c.pending = total;
  return { total, ...c, complete: c.ok === total && total > 0 };
}

/** Odcinki, które da się ponowić/wznowić (cokolwiek poza `ok`). */
export function incompleteEpisodeIds(episodes: LoadedEpisode[], results: Map<string, EpisodeResult>): Set<string> {
  return new Set(episodes.filter((e) => !e.error && !summarizeEpisode(results.get(e.id), e.entries.length).complete).map((e) => e.id));
}

export interface PreviewRow {
  index: number;
  start: string;
  end: string;
  source: string;
  translation: string;
  /** Łamanie linii zostało zmienione względem odpowiedzi modelu (opcja automatycznego łamania). */
  rewrapped: boolean;
  /** Tłumaczenie dokładnie tak, jak zwrócił model (przed zmianą łamania). */
  modelTranslation: string;
  status: EpisodeResult["entries"][number]["status"];
  warnings: EntryWarning[];
}

export function previewRows(
  ep: LoadedEpisode,
  result: EpisodeResult | undefined,
  terms: Glossary["terms"],
  opts: { wrap?: boolean } = {},
): PreviewRow[] {
  if (!result) return [];
  const plain = assembleEntries(ep.entries, result);
  const assembled = assembleEntries(ep.entries, result, opts);
  const reports = reportEpisode(ep.entries, result, terms.map((t) => ({ source: t.source, target: t.target })), opts);
  return ep.entries.map((e, i) => ({
    index: e.index,
    start: e.start,
    end: e.end,
    source: e.lines.join("\n"),
    translation: assembled[i]!.lines.join("\n"),
    modelTranslation: plain[i]!.lines.join("\n"),
    rewrapped: assembled[i]!.lines.join("\n") !== plain[i]!.lines.join("\n"),
    status: result.entries[i]!.status,
    warnings: reports[i]!.warnings,
  }));
}

export function outputSrt(ep: LoadedEpisode, result: EpisodeResult, opts: { wrap?: boolean } = {}): string {
  return serializeSrt(assembleEntries(ep.entries, result, opts));
}
