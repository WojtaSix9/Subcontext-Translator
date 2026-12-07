import { tagsMatch, extractTags } from "../srt/tags";

export interface SentEntry {
  id: number;
  text: string;
}

export interface BatchValidation {
  ok: boolean;
  /** Twarde błędy, po jednym zdaniu; nadają się do wstawienia w prompt ponowienia. */
  errors: string[];
}

/** Twarde błędy: id/kolejność/duplikaty, puste tłumaczenia, niezgodne tagi. */
export function validateBatch(sent: SentEntry[], received: SentEntry[]): BatchValidation {
  const errors: string[] = [];
  const sentIds = sent.map((e) => e.id);
  const gotIds = received.map((e) => e.id);

  const dupes = [...new Set(gotIds.filter((id, i) => gotIds.indexOf(id) !== i))];
  if (dupes.length) errors.push(`Duplicate ids in output: ${dupes.join(", ")}.`);

  const gotSet = new Set(gotIds);
  const sentSet = new Set(sentIds);
  const missing = sentIds.filter((id) => !gotSet.has(id));
  const extra = [...gotSet].filter((id) => !sentSet.has(id));
  if (missing.length) errors.push(`Missing ids in output: ${missing.join(", ")}.`);
  if (extra.length) errors.push(`Unexpected ids in output: ${extra.join(", ")}.`);
  if (received.length !== sent.length && !missing.length && !extra.length && !dupes.length) {
    errors.push(`Expected ${sent.length} entries, got ${received.length}.`);
  }
  if (!missing.length && !extra.length && !dupes.length && gotIds.some((id, i) => id !== sentIds[i])) {
    errors.push("Output entries are not in the same order as the input.");
  }

  const byId = new Map(received.map((e) => [e.id, e.text]));
  for (const s of sent) {
    const t = byId.get(s.id);
    if (t === undefined) continue;
    if (s.text.trim() !== "" && t.trim() === "") {
      errors.push(`Entry ${s.id}: translation is empty.`);
      continue;
    }
    if (!tagsMatch(s.text, t)) {
      errors.push(
        `Entry ${s.id}: formatting tags differ. Source has [${extractTags(s.text).join(" ")}], output has [${extractTags(t).join(" ")}].`,
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Skraca błędy do krótkiej wskazówki dla promptu (limit schematu żądania: 500 znaków). */
export function errorsToHint(errors: string[], maxChars = 480): string {
  let out = "";
  for (const e of errors) {
    if ((out + " " + e).length > maxChars) break;
    out += (out ? " " : "") + e;
  }
  return out || errors[0]!.slice(0, maxChars);
}
