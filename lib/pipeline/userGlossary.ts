import type { Glossary } from "../llm/schemas";

export interface ParsedUserGlossary {
  terms: Glossary["terms"];
  characters: Glossary["characters"];
  /** Linie, których nie udało się zinterpretować (do pokazania w UI). */
  ignored: string[];
}

/**
 * Glosariusz wpisany ręcznie, bez wywołania modelu. Format, jedna pozycja na linię:
 *   Raven = Kruk                       termin (opcjonalnie: "Raven = Kruk | nie odmieniać")
 *   Captain Blighty -> Kapitan Blighty alternatywnie "=>" lub "->"
 *   Alfie: mężczyzna, do Marthy na ty  postać (opis dowolny)
 *   # komentarz
 */
export function parseUserGlossary(text: string): ParsedUserGlossary {
  const terms: Glossary["terms"] = [];
  const characters: Glossary["characters"] = [];
  const ignored: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const t = /^(.+?)\s*(?:=>|->|=)\s*(.+)$/.exec(line);
    if (t) {
      const [target, note = ""] = t[2]!.split("|").map((x) => x.trim());
      if (t[1]!.trim() && target) terms.push({ source: t[1]!.trim(), target, note });
      else ignored.push(line);
      continue;
    }
    const c = /^([^:]{1,60}):\s*(.+)$/.exec(line);
    if (c) {
      characters.push({ name: c[1]!.trim(), notes: c[2]!.trim(), address_forms: "" });
      continue;
    }
    ignored.push(line);
  }
  return { terms, characters, ignored };
}

const key = (s: string) => s.trim().toLowerCase();

/** Wpisy użytkownika mają pierwszeństwo przed automatycznymi (po `source` / `name`). */
export function mergeUserGlossary(
  auto: Glossary | null,
  user: Pick<ParsedUserGlossary, "terms" | "characters">,
  seriesSummary?: string,
): Glossary {
  const base: Glossary = auto ?? { series_summary: "", characters: [], terms: [], episode_summaries: [] };
  const userTerms = new Set(user.terms.map((t) => key(t.source)));
  const userChars = new Set(user.characters.map((c) => key(c.name)));
  return {
    series_summary: seriesSummary?.trim() || base.series_summary,
    characters: [...user.characters, ...base.characters.filter((c) => !userChars.has(key(c.name)))],
    terms: [...user.terms, ...base.terms.filter((t) => !userTerms.has(key(t.source)))],
    episode_summaries: base.episode_summaries,
  };
}
