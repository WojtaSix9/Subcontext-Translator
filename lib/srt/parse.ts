import type { SrtEntry, SrtFile, SrtWarning } from "./types";

const TIMING_RE =
  /^\s*(\d{1,3}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,3}:\d{2}:\d{2}[,.]\d{1,3})(.*)$/;
const INDEX_RE = /^\s*(\d+)\s*$/;

/**
 * Parsuje tekst SRT (już zdekodowany). Obsługuje CRLF/LF/CR, BOM, wpisy
 * wielolinijkowe, puste linie na końcu, timecody z przecinkiem lub kropką,
 * brakujące/zduplikowane indeksy (zachowuje oryginalne, dodaje ostrzeżenia)
 * oraz puste wpisy tekstowe.
 */
export function parseSrt(input: string): SrtFile {
  const text = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const raw = text.split("\n");
  const entries: SrtEntry[] = [];
  const warnings: SrtWarning[] = [];

  let i = 0;
  while (i < raw.length) {
    const line = raw[i] ?? "";
    if (line.trim() === "") {
      i++;
      continue;
    }

    let index: number | null = null;
    let timingLine = line;
    let timingAt = i;

    if (!TIMING_RE.test(line)) {
      const idx = INDEX_RE.exec(line);
      const next = raw[i + 1];
      if (idx && next !== undefined && TIMING_RE.test(next)) {
        index = Number(idx[1]);
        timingLine = next;
        timingAt = i + 1;
      } else {
        warnings.push({
          code: "skipped-line",
          position: i + 1,
          message: `Pominięto nierozpoznaną linię ${i + 1}.`,
        });
        i++;
        continue;
      }
    }

    const m = TIMING_RE.exec(timingLine)!;
    const body: string[] = [];
    let j = timingAt + 1;
    while (j < raw.length && (raw[j] ?? "").trim() !== "") {
      body.push(raw[j] as string);
      j++;
    }

    const position = entries.length;
    if (index === null) {
      index = position + 1;
      warnings.push({
        code: "missing-index",
        position,
        message: `Wpis na pozycji ${position + 1} nie ma numeru; nadano ${index}.`,
      });
    }
    const entry: SrtEntry = { index, start: m[1]!, end: m[2]!, lines: body };
    const suffix = m[3]!.trim();
    if (suffix) entry.timingSuffix = m[3]!.replace(/\s+$/, "");
    if (body.length === 0) {
      warnings.push({
        code: "empty-text",
        position,
        message: `Wpis ${index} nie ma tekstu.`,
      });
    }
    entries.push(entry);
    i = j;
  }

  const seen = new Set<number>();
  entries.forEach((e, position) => {
    if (seen.has(e.index)) {
      warnings.push({
        code: "duplicate-index",
        position,
        message: `Zduplikowany numer wpisu ${e.index} (pozycja ${position + 1}).`,
      });
    }
    seen.add(e.index);
    const prev = entries[position - 1];
    if (prev && e.index !== prev.index + 1) {
      warnings.push({
        code: "non-sequential-index",
        position,
        message: `Numer ${e.index} nie następuje po ${prev.index} (pozycja ${position + 1}).`,
      });
    }
  });

  return { entries, warnings };
}
