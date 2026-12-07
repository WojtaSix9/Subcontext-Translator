import type { Glossary } from "../llm/schemas";

/** Glosariusz (własne pozycje użytkownika) jest zamrożony na czas tłumaczenia (próba zapisu rzuca w trybie strict). */
export function freezeGlossary(g: Glossary): Readonly<Glossary> {
  return Object.freeze({
    series_summary: g.series_summary,
    characters: Object.freeze(g.characters.map((c) => Object.freeze({ ...c }))) as Glossary["characters"],
    terms: Object.freeze(g.terms.map((t) => Object.freeze({ ...t }))) as Glossary["terms"],
    episode_summaries: Object.freeze(g.episode_summaries.map((s) => Object.freeze({ ...s }))) as Glossary["episode_summaries"],
  });
}
