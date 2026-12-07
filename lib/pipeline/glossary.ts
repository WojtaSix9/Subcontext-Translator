import type { ExtractGlossaryInput, ExtractGlossaryResult, Usage } from "../llm/provider";
import type { Glossary } from "../llm/schemas";
import type { SrtEntry } from "../srt";
import { withBackoff, type BackoffOptions } from "./backoff";
import { runPool } from "./pool";
import { isTransient } from "./repair";

export type ExtractFn = (input: ExtractGlossaryInput) => Promise<ExtractGlossaryResult>;

/** Tekst odcinka dla przebiegu 0: sam tekst, bez numerów i timecodów, bez tagów formatujących. */
export function episodeText(entries: SrtEntry[]): string {
  return entries
    .map((e) => e.lines.join(" ").replace(/<\/?[a-zA-Z][^>]*>|\{\\[^}]*\}/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const key = (s: string) => s.trim().toLowerCase();

function appendUnique(a: string, b: string): string {
  if (!b.trim() || key(a).includes(key(b))) return a;
  if (!a.trim()) return b;
  return `${a}; ${b}`;
}

/** Scala wyniki ekstrakcji: terminy po `source` (pierwszy wygrywa), postacie po `name`. */
export function mergeGlossaries(parts: Glossary[]): Glossary {
  const characters = new Map<string, Glossary["characters"][number]>();
  const terms = new Map<string, Glossary["terms"][number]>();
  const summaries = new Map<string, string>();
  let series = "";

  for (const g of parts) {
    if (!series.trim()) series = g.series_summary;
    for (const c of g.characters) {
      const k = key(c.name);
      const prev = characters.get(k);
      characters.set(
        k,
        prev
          ? { name: prev.name, notes: appendUnique(prev.notes, c.notes), address_forms: appendUnique(prev.address_forms, c.address_forms) }
          : { ...c },
      );
    }
    for (const t of g.terms) if (!terms.has(key(t.source))) terms.set(key(t.source), { ...t });
    for (const s of g.episode_summaries) if (!summaries.has(key(s.episode))) summaries.set(key(s.episode), s.summary);
  }

  const order = parts.flatMap((g) => g.episode_summaries.map((s) => s.episode));
  const seen = new Set<string>();
  const episode_summaries: Glossary["episode_summaries"] = [];
  for (const ep of order) {
    if (seen.has(key(ep))) continue;
    seen.add(key(ep));
    episode_summaries.push({ episode: ep, summary: summaries.get(key(ep)) ?? "" });
  }
  return { series_summary: series, characters: [...characters.values()], terms: [...terms.values()], episode_summaries };
}

export interface BuildGlossaryParams {
  targetLanguage: string;
  context: ExtractGlossaryInput["context"];
  episodes: { episode: string; text: string }[];
}

export interface BuildGlossaryOptions {
  /** Bezpieczny budżet znaków na jedno wywołanie (~3-4 znaki na token). Powyżej: ekstrakcja per odcinek. */
  maxCharsPerCall: number;
  concurrency: number;
  backoff: Partial<BackoffOptions>;
}

export const DEFAULT_GLOSSARY_OPTIONS: BuildGlossaryOptions = {
  maxCharsPerCall: 300_000,
  concurrency: 2,
  backoff: {},
};

/** Dzieli zbyt długi tekst po liniach na kawałki <= max znaków. */
function chunkText(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if (cur.length + line.length + 1 > max && cur) {
      out.push(cur);
      cur = "";
    }
    cur += (cur ? "\n" : "") + line;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Przebieg 0. Cały sezon w jednym wywołaniu, jeśli mieści się w budżecie;
 * w przeciwnym razie osobno dla odcinków (długie dzielone dalej) i scalenie.
 */
export async function buildGlossary(
  extract: ExtractFn,
  params: BuildGlossaryParams,
  options: Partial<BuildGlossaryOptions> = {},
): Promise<{ glossary: Glossary; usage: Usage; calls: number; notices: string[]; mode: "single" | "per-episode" }> {
  const o = { ...DEFAULT_GLOSSARY_OPTIONS, ...options };
  const total = params.episodes.reduce((n, e) => n + e.text.length, 0);
  let usage: Usage = {};
  const notices: string[] = [];
  let calls = 0;

  const call = async (episodes: { episode: string; text: string }[]) => {
    const r = await withBackoff(
      () => {
        calls++;
        return extract({ targetLanguage: params.targetLanguage, context: params.context, episodes });
      },
      isTransient,
      o.backoff,
    );
    usage = {
      inputTokens: (usage.inputTokens ?? 0) + (r.usage.inputTokens ?? 0),
      outputTokens: (usage.outputTokens ?? 0) + (r.usage.outputTokens ?? 0),
      thoughtTokens: (usage.thoughtTokens ?? 0) + (r.usage.thoughtTokens ?? 0),
    };
    if (r.notice && !notices.includes(r.notice)) notices.push(r.notice);
    return r.glossary;
  };

  if (total <= o.maxCharsPerCall) {
    return { glossary: await call(params.episodes), usage, calls, notices, mode: "single" };
  }

  const jobs = params.episodes.flatMap((e) => chunkText(e.text, o.maxCharsPerCall).map((text) => ({ episode: e.episode, text })));
  const results: Glossary[] = new Array(jobs.length);
  await runPool(jobs, o.concurrency, async (job, i) => {
    results[i] = await call([job]);
  });
  return { glossary: mergeGlossaries(results), usage, calls, notices, mode: "per-episode" };
}

/** Zatwierdzony glosariusz jest zamrożony na czas tłumaczenia (próba zapisu rzuca w trybie strict). */
export function freezeGlossary(g: Glossary): Readonly<Glossary> {
  return Object.freeze({
    series_summary: g.series_summary,
    characters: Object.freeze(g.characters.map((c) => Object.freeze({ ...c }))) as Glossary["characters"],
    terms: Object.freeze(g.terms.map((t) => Object.freeze({ ...t }))) as Glossary["terms"],
    episode_summaries: Object.freeze(g.episode_summaries.map((s) => Object.freeze({ ...s }))) as Glossary["episode_summaries"],
  });
}
