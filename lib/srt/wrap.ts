import { stripTags } from "./tags";

export interface WrapOptions {
  maxLineChars: number;
  maxLines: number;
}

export const DEFAULT_WRAP: WrapOptions = { maxLineChars: 42, maxLines: 2 };

const visible = (s: string) => stripTags(s).length;
const OPEN = /^<([ibu])(\s[^>]*)?>$/i;
const CLOSE = /^<\/([ibu])>$/i;

/** Otwarte tagi <i>/<b>/<u> na końcu fragmentu (do zamknięcia i ponownego otwarcia przy łamaniu). */
function openTags(text: string): string[] {
  const stack: string[] = [];
  for (const t of text.match(/<\/?[a-zA-Z][^>]*>/g) ?? []) {
    if (OPEN.test(t)) stack.push(t);
    else {
      const c = CLOSE.exec(t);
      if (c) {
        const i = stack.map((x) => OPEN.exec(x)![1]!.toLowerCase()).lastIndexOf(c[1]!.toLowerCase());
        if (i >= 0) stack.splice(i, 1);
      }
    }
  }
  return stack;
}

const closerFor = (open: string) => `</${OPEN.exec(open)![1]!.toLowerCase()}>`;

/**
 * Łamie TYLKO wpisy naruszające limity (linia za długa lub za dużo linii); pozostałe zostają
 * tak, jak podzielił je model. Dzieli na dwie linie o zbliżonej długości, wolimy cięcie po
 * znaku interpunkcyjnym. Dialogi z myślnikami i wpisy, których nie da się zmieścić w limicie,
 * zwracamy bez zmian. Tagi <i>/<b>/<u> przecięte przez łamanie są zamykane i otwierane ponownie.
 */
export function wrapEntryLines(lines: string[], opts: WrapOptions = DEFAULT_WRAP): string[] {
  const violates = lines.length > opts.maxLines || lines.some((l) => visible(l) > opts.maxLineChars);
  if (!violates) return lines;
  if (opts.maxLines < 2) return lines;
  if (lines.length >= 2 && lines.every((l) => /^\s*(<[^>]+>)*\s*[-–—]\s/.test(l))) return lines; // dialog

  const words = lines.join(" ").split(/\s+/).filter(Boolean);
  const total = visible(words.join(" "));
  if (total <= opts.maxLineChars) return [words.join(" ")];

  let best: { i: number; score: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const la = visible(a);
    const lb = visible(b);
    if (la > opts.maxLineChars || lb > opts.maxLineChars) continue;
    const punct = /[,.;:!?…]["”')]*(<\/[a-z]>)?$/i.test(a) ? 6 : 0;
    const score = Math.abs(la - lb) - punct;
    if (!best || score < best.score) best = { i, score };
  }
  if (!best) return lines;

  const first = words.slice(0, best.i).join(" ");
  const second = words.slice(best.i).join(" ");
  const open = openTags(first);
  if (open.length === 0) return [first, second];
  return [first + [...open].reverse().map(closerFor).join(""), open.join("") + second];
}
