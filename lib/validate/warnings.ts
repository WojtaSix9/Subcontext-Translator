import { stripTags } from "../srt/tags";
import { timecodeToMs } from "../srt/time";

export const LIMITS = { maxLineChars: 42, maxLines: 2, maxCps: 20, readingSpeedWorseFactor: 1.25 } as const;

export type WarningCode = "line-too-long" | "too-many-lines" | "reading-speed" | "glossary-missing";

export interface EntryWarning {
  code: WarningCode;
  message: string;
}

export interface GlossaryTerm {
  source: string;
  target: string;
}

export interface WarningInput {
  sourceText: string;
  translatedLines: string[];
  start: string;
  end: string;
  terms?: GlossaryTerm[];
}

/** Ostrzeżenia nieblokujące: pokazywane w UI, nie wywołują ponowień. */
export function entryWarnings(input: WarningInput): EntryWarning[] {
  const out: EntryWarning[] = [];
  const lines = input.translatedLines.map(stripTags);

  const longest = Math.max(0, ...lines.map((l) => l.length));
  if (longest > LIMITS.maxLineChars) {
    out.push({ code: "line-too-long", message: `Linia ma ${longest} znaków (limit ${LIMITS.maxLineChars}).` });
  }
  if (lines.length > LIMITS.maxLines) {
    out.push({ code: "too-many-lines", message: `${lines.length} linii (limit ${LIMITS.maxLines}).` });
  }

  const ms = timecodeToMs(input.end) - timecodeToMs(input.start);
  if (ms > 0) {
    const chars = lines.join("").replace(/\s+/g, " ").trim().length;
    const cps = chars / (ms / 1000);
    // Polski tekst jest zwykle dłuższy od angielskiego, więc samo przekroczenie progu to szum:
    // ostrzegamy tylko, gdy tłumaczenie jest wyraźnie szybsze do czytania niż oryginał.
    const srcChars = stripTags(input.sourceText).replace(/\s+/g, " ").trim().length;
    const srcCps = srcChars / (ms / 1000);
    if (cps > LIMITS.maxCps && cps > srcCps * LIMITS.readingSpeedWorseFactor) {
      out.push({ code: "reading-speed", message: `Prędkość czytania ${cps.toFixed(1)} zn./s (limit ${LIMITS.maxCps}, oryginał ${srcCps.toFixed(1)}).` });
    }
  }

  const src = input.sourceText.toLowerCase();
  const tr = lines.join(" ").toLowerCase();
  for (const t of input.terms ?? []) {
    if (!t.source.trim() || !t.target.trim()) continue;
    if (!src.includes(t.source.toLowerCase())) continue;
    // Polska fleksja: porównujemy rdzeń (cel bez 2 ostatnich liter, min. 3 znaki).
    const target = t.target.toLowerCase();
    const stem = target.slice(0, Math.max(3, target.length - 2));
    if (!tr.includes(stem)) {
      out.push({ code: "glossary-missing", message: `Brak terminu z glosariusza: "${t.source}" → "${t.target}".` });
    }
  }
  return out;
}
