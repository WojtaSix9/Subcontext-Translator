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
