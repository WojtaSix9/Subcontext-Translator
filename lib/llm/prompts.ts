import type { TranslateRequest } from "./schemas";

export function translateSystemPrompt(targetLanguage: string): string {
  return `You are a professional subtitle translator. Translate English subtitles to natural, idiomatic ${targetLanguage}.

Rules:
- Match register and tone; keep each character's voice consistent across the whole series.
- Use the glossary terms exactly as given. Follow the address forms (informal "ty" / formal "Pan"/"Pani") per character pair.
- Do not translate or alter ids. Return exactly one output entry per input entry, in the same order, with the same ids.
- Preserve formatting tags (<i>, </i>, <b>, {\\an8} etc.) and line breaks as in the source: the same tags, the same number of lines where natural.
- Keep sound cues in brackets and translate them (e.g. [music] -> [muzyka]); keep ♪ symbols.
- Keep lines short and readable: max ~42 characters per line, max 2 lines, concise wording (${targetLanguage} tends to run longer than English).
- Dialogue dashes ("- ") at the start of lines stay as in the source.
- Context entries are read-only reference. Never output them. Translate only the entries under "TRANSLATE".
- Output only JSON matching the schema.`;
}

export function translateUserPrompt(req: TranslateRequest): string {
  const c = req.context;
  const parts: string[] = [];

  if (c.title) parts.push(`SERIES: ${c.title}`);
  if (c.seriesSummary) parts.push(`SERIES SUMMARY: ${c.seriesSummary}`);
  if (c.tone) parts.push(`TONE: ${c.tone}`);
  if (c.defaultAddressForm) parts.push(`DEFAULT ADDRESS FORM: ${c.defaultAddressForm}`);
  if (c.notes) parts.push(`USER NOTES: ${c.notes}`);
  if (c.previousEpisodeSummary) parts.push(`PREVIOUSLY (previous episode): ${c.previousEpisodeSummary}`);

  if (c.characters?.length) {
    parts.push(
      "CHARACTERS AND ADDRESS FORMS:\n" +
        c.characters.map((x) => `- ${x.name}: ${x.notes}${x.address_forms ? `; address: ${x.address_forms}` : ""}`).join("\n"),
    );
  }
  if (c.terms?.length) {
    parts.push(
      "GLOSSARY (use exactly):\n" +
        c.terms.map((t) => `- ${t.source} => ${t.target}${t.note ? ` (${t.note})` : ""}`).join("\n"),
    );
  }
  if (req.before.length) {
    parts.push(
      "CONTEXT BEFORE (read-only, already translated):\n" +
        req.before
          .map((e) => `[${e.id}] EN: ${oneLine(e.source)}${e.translation ? `\n     ${req.targetLanguage}: ${oneLine(e.translation)}` : ""}`)
          .join("\n"),
    );
  }
  if (req.after.length) {
    parts.push(
      "CONTEXT AFTER (read-only, source only):\n" + req.after.map((e) => `[${e.id}] EN: ${oneLine(e.source)}`).join("\n"),
    );
  }
  if (req.retryHint) parts.push(`PREVIOUS ATTEMPT FAILED: ${req.retryHint}\nFix this.`);

  parts.push(`TRANSLATE (JSON array of {id, text}; "\\n" is a line break):\n${JSON.stringify(req.entries)}`);
  return parts.join("\n\n");
}

function oneLine(s: string): string {
  return s.replace(/\n/g, " / ");
}

export function glossarySystemPrompt(targetLanguage: string): string {
  return `You prepare a translation glossary and episode summaries for English TV subtitles that will be translated into ${targetLanguage}.
You receive the dialogue of one or more episodes, each introduced by a line "### EPISODE: <label>".

Return JSON with:
- series_summary: 2-4 sentences about the series and its tone, in ${targetLanguage}.
- characters: every recurring or important character: name (as in the subtitles), notes (gender, role, nicknames, speech style), address_forms (who addresses whom with informal "ty" or formal "Pan"/"Pani", e.g. "Alfie -> Martha: ty; Martha -> Aziz: Pan"). Notes and address_forms in ${targetLanguage}.
- terms: proper names, places, organizations, technical or in-universe terms, recurring phrases and catchphrases that must be translated consistently. source = exact English form; target = the ${targetLanguage} form in base form (nominative), keeping names untranslated unless a well-established translation exists; note = short hint (may be empty). Skip ordinary words. At most 80 terms, most important first.
- episode_summaries: one item per episode, episode = the label exactly as given, summary = 2-4 sentences in ${targetLanguage} (used as "previously on" context).

Base everything only on the provided dialogue. Output only JSON matching the schema.`;
}

export function glossaryUserPrompt(input: {
  context: { title?: string; tone?: string; defaultAddressForm?: string; notes?: string };
  episodes: { episode: string; text: string }[];
}): string {
  const c = input.context;
  const head: string[] = [];
  if (c.title) head.push(`SERIES: ${c.title}`);
  if (c.tone) head.push(`TONE: ${c.tone}`);
  if (c.defaultAddressForm) head.push(`DEFAULT ADDRESS FORM: ${c.defaultAddressForm}`);
  if (c.notes) head.push(`USER NOTES: ${c.notes}`);
  const body = input.episodes.map((e) => `### EPISODE: ${e.episode}\n${e.text}`).join("\n\n");
  return [...head, body].join("\n\n");
}
