import type { SrtEntry } from "../srt";
import { entryWarnings, type EntryWarning, type GlossaryTerm } from "../validate/warnings";
import type { EpisodeResult } from "./episode";

/** Składa wpisy wynikowe z ORYGINALNYCH numerów i timecodów + przetłumaczonego tekstu. */
export function assembleEntries(source: SrtEntry[], result: EpisodeResult): SrtEntry[] {
  return source.map((e, i) => {
    const r = result.entries[i];
    const text = r && r.status !== "pending" ? r.text : e.lines.join("\n");
    return { ...e, lines: text === "" ? [] : text.split("\n") };
  });
}

export interface EntryReport {
  position: number;
  index: number;
  status: EpisodeResult["entries"][number]["status"];
  warnings: EntryWarning[];
}

/** Ostrzeżenia i statusy do UI (podgląd, lista problemów). */
export function reportEpisode(source: SrtEntry[], result: EpisodeResult, terms: GlossaryTerm[] = []): EntryReport[] {
  const assembled = assembleEntries(source, result);
  return source.map((e, i) => {
    const r = result.entries[i]!;
    const warnings =
      r.status === "ok"
        ? entryWarnings({ sourceText: e.lines.join("\n"), translatedLines: assembled[i]!.lines, start: e.start, end: e.end, terms })
        : [];
    return { position: i, index: e.index, status: r.status, warnings };
  });
}
