/** Tagi formatujące: HTML-owe (<i>, </i>, <font ...>) i ASS-owe ({\an8}). */
const TAG_RE = /<\/?[a-zA-Z][^>]*>|\{\\[^}]*\}/g;

export function extractTags(text: string): string[] {
  return text.match(TAG_RE) ?? [];
}

export function stripTags(text: string): string {
  return text.replace(TAG_RE, "");
}

/** Czy oba teksty mają tę samą liczbę i rodzaj tagów (z pominięciem kolejności). */
export function tagsMatch(source: string, translation: string): boolean {
  const a = extractTags(source).map((t) => t.toLowerCase()).sort();
  const b = extractTags(translation).map((t) => t.toLowerCase()).sort();
  return a.length === b.length && a.every((t, i) => t === b[i]);
}
