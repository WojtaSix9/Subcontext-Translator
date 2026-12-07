import type { SrtEntry } from "./types";

export interface SerializeOptions {
  /** Końcówka linii. Domyślnie CRLF (konwencja SRT). */
  eol?: "\r\n" | "\n";
}

/**
 * Składa SRT z wpisów. Nie zmienia numerów ani timecodów.
 *
 * Normalizacja (świadoma): końcówki linii ujednolicone do `eol`, jedna pusta
 * linia między wpisami, dokładnie jedna końcówka na końcu pliku, separator
 * timecodów zawsze jako " --> ". Plik już znormalizowany daje round-trip
 * bajt w bajt; reszta różni się tylko tymi elementami. BOM nie jest dopisywany.
 */
export function serializeSrt(entries: SrtEntry[], opts: SerializeOptions = {}): string {
  const eol = opts.eol ?? "\r\n";
  if (entries.length === 0) return "";
  const blocks = entries.map((e) =>
    [String(e.index), `${e.start} --> ${e.end}${e.timingSuffix ?? ""}`, ...e.lines].join(eol),
  );
  return blocks.join(eol + eol) + eol;
}
