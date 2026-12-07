import type { Usage } from "../llm/provider";
import type { Glossary } from "../llm/schemas";
import { assembleEntries, reportEpisode } from "../pipeline/assemble";
import { createHttpExtract } from "../pipeline/client";
import type { EpisodeResult } from "../pipeline/episode";
import { buildGlossary, episodeText, type ExtractFn } from "../pipeline/glossary";
import type { UserContext } from "../pipeline/season";
import { mergeUserGlossary, parseUserGlossary } from "../pipeline/userGlossary";
import { serializeSrt } from "../srt";
import type { EntryWarning } from "../validate/warnings";
import type { LoadedEpisode } from "./files";

export type GlossaryMode = "auto" | "manual";

export interface GlossaryDraft {
  glossary: Glossary;
  /** Linie z ręcznego glosariusza, których nie udało się odczytać. */
  ignored: string[];
  calls: number;
  usage: Usage;
  notices: string[];
}

/** Notatka dla modelu zależna od opcji "zostaw nazwy własne". */
export function userContextWithOptions(user: UserContext, keepProperNames: boolean): UserContext {
  if (!keepProperNames) return user;
  const rule = "Keep proper names (people, places, brands) untranslated unless the glossary says otherwise.";
  return { ...user, notes: user.notes?.trim() ? `${user.notes.trim()}\n${rule}` : rule };
}

/**
 * Krok 2: szkic glosariusza. "auto" = przebieg 0 (1+ zapytań); "manual" = tylko tekst
 * wpisany przez użytkownika, bez wywołania modelu. Wpisy użytkownika mają pierwszeństwo.
 */
export async function draftGlossary(args: {
  episodes: LoadedEpisode[];
  user: UserContext;
  mode: GlossaryMode;
  manualText: string;
  extract?: ExtractFn;
  apiKey?: string;
  targetLanguage?: string;
}): Promise<GlossaryDraft> {
  const parsed = parseUserGlossary(args.manualText);
  let auto: Glossary | null = null;
  let calls = 0;
  let usage: Usage = {};
  let notices: string[] = [];
  if (args.mode === "auto") {
    const extract = args.extract ?? createHttpExtract({ apiKey: args.apiKey });
    const r = await buildGlossary(extract, {
      targetLanguage: args.targetLanguage ?? "Polish",
      context: args.user,
      episodes: args.episodes.map((e) => ({ episode: e.id, text: episodeText(e.entries) })),
    });
    auto = r.glossary;
    ({ calls, usage, notices } = r);
  }
  const glossary = mergeUserGlossary(auto, parsed);
  // Każdy odcinek ma wiersz streszczenia do ręcznej edycji.
  const known = new Set(glossary.episode_summaries.map((s) => s.episode.trim().toLowerCase()));
  for (const e of args.episodes) {
    if (!known.has(e.id.trim().toLowerCase())) glossary.episode_summaries.push({ episode: e.id, summary: "" });
  }
  return { glossary, ignored: parsed.ignored, calls, usage, notices };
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
