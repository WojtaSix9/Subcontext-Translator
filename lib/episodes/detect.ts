export type EpisodeMethod = "SxxExx" | "NxNN" | "E" | "dash" | "natural";

export interface DetectedEpisode {
  name: string;
  season: number | null;
  episode: number | null;
  method: EpisodeMethod;
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function stripExt(name: string): string {
  return name.replace(/\.[A-Za-z0-9]{1,4}$/, "");
}

/** Wykrywa sezon/odcinek z jednej nazwy pliku. */
export function detectEpisode(fileName: string): DetectedEpisode {
  const base = stripExt(fileName);
  let m: RegExpExecArray | null;

  if ((m = /(?:^|[^A-Za-z0-9])S(\d{1,2})[ ._-]?E(\d{1,3})(?![0-9])/i.exec(base))) {
    return { name: fileName, season: Number(m[1]), episode: Number(m[2]), method: "SxxExx" };
  }
  if ((m = /(?:^|[^A-Za-z0-9])(\d{1,2})x(\d{2,3})(?![0-9A-Za-z])/i.exec(base))) {
    return { name: fileName, season: Number(m[1]), episode: Number(m[2]), method: "NxNN" };
  }
  if ((m = /(?:^|[^A-Za-z0-9])E(?:p(?:isode)?)?[ ._-]?(\d{1,3})(?![0-9A-Za-z])/i.exec(base))) {
    return { name: fileName, season: null, episode: Number(m[1]), method: "E" };
  }
  if ((m = /[\s._]-[\s._]*(\d{1,3})(?=[\s._-]|$)/.exec(base))) {
    return { name: fileName, season: null, episode: Number(m[1]), method: "dash" };
  }
  return { name: fileName, season: null, episode: null, method: "natural" };
}

/**
 * Zwraca nazwy w kolejności odcinków: najpierw wykryte (sezon, odcinek),
 * potem reszta naturalnym sortowaniem nazw. Sortowanie jest stabilne.
 */
export function orderEpisodes(fileNames: string[]): DetectedEpisode[] {
  const detected = fileNames.map(detectEpisode);
  return detected
    .map((d, i) => ({ d, i }))
    .sort((a, b) => {
      const ae = a.d.episode !== null;
      const be = b.d.episode !== null;
      if (ae !== be) return ae ? -1 : 1;
      if (ae && be) {
        const s = (a.d.season ?? 0) - (b.d.season ?? 0);
        if (s !== 0) return s;
        const e = (a.d.episode as number) - (b.d.episode as number);
        if (e !== 0) return e;
      }
      return collator.compare(a.d.name, b.d.name) || a.i - b.i;
    })
    .map((x) => x.d);
}
