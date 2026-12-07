import { orderEpisodes, type EpisodeMethod } from "../episodes/detect";
import { decodeSrtBytes, parseSrt, type DetectedEncoding, type SrtEntry, type SrtWarning } from "../srt";

export interface InputFile {
  name: string;
  bytes: Uint8Array;
}

export interface LoadedEpisode {
  /** Unikalna etykieta odcinka (nazwa pliku bez rozszerzenia); używana w streszczeniach. */
  id: string;
  fileName: string;
  entries: SrtEntry[];
  encoding: DetectedEncoding;
  warnings: SrtWarning[];
  detectedBy: EpisodeMethod;
  /** Plik nie nadaje się do tłumaczenia (np. brak wpisów). */
  error?: string;
}

const stripExt = (n: string) => n.replace(/\.srt$/i, "");

/** Nazwa wyjściowa: `<oryginalna-nazwa>.pl.srt`. */
export function outputFileName(fileName: string): string {
  return `${stripExt(fileName)}.pl.srt`;
}

/** Wczytuje pliki, ustawia je w wykrytej kolejności odcinków. */
export function loadEpisodes(files: InputFile[], existing: LoadedEpisode[] = []): LoadedEpisode[] {
  const usedIds = new Set(existing.map((e) => e.id));
  const usedNames = new Set(existing.map((e) => e.fileName));
  const prepared = files.map((f) => {
    let name = f.name;
    for (let n = 2; usedNames.has(name); n++) name = `${stripExt(f.name)} (${n})${/\.srt$/i.test(f.name) ? ".srt" : ""}`;
    usedNames.add(name);
    return { ...f, name };
  });
  const byName = new Map(prepared.map((f) => [f.name, f]));
  const loaded = orderEpisodes(prepared.map((f) => f.name)).map((d) => {
    const f = byName.get(d.name)!;
    let id = stripExt(d.name);
    for (let n = 2; usedIds.has(id); n++) id = `${stripExt(d.name)} (${n})`;
    usedIds.add(id);
    const decoded = decodeSrtBytes(f.bytes);
    const parsed = parseSrt(decoded.text);
    const ep: LoadedEpisode = {
      id,
      fileName: d.name,
      entries: parsed.entries,
      encoding: decoded.encoding,
      warnings: parsed.warnings,
      detectedBy: d.method,
      ...(parsed.entries.length === 0 ? { error: "Nie znaleziono żadnych wpisów napisów." } : {}),
    };
    return ep;
  });
  return [...existing, ...loaded];
}

/** Ponownie ustawia odcinki wg automatycznego wykrywania kolejności. */
export function sortEpisodes(list: LoadedEpisode[]): LoadedEpisode[] {
  const byName = new Map(list.map((e) => [e.fileName, e]));
  return orderEpisodes(list.map((e) => e.fileName)).map((d) => byName.get(d.name)!);
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item as T);
  return out;
}
