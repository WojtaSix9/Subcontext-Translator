import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { loadEpisodes, moveItem, outputFileName, sortEpisodes } from "../lib/app/files";
import { draftGlossary, incompleteEpisodeIds, previewRows, summarizeEpisode, userContextWithOptions } from "../lib/app/session";
import { buildZip } from "../lib/app/zip";
import type { EpisodeResult } from "../lib/pipeline/episode";
import { emptyStats } from "../lib/pipeline/episode";

const enc = (s: string) => new TextEncoder().encode(s);
const srt = (n: number) =>
  Array.from({ length: n }, (_, i) => `${i + 1}\r\n00:00:0${i},000 --> 00:00:0${i},900\r\nLine ${i + 1}\r\n`).join("\r\n");

describe("pliki", () => {
  it("wykrywa kolejność odcinków i nadaje unikalne id", () => {
    const eps = loadEpisodes([
      { name: "Show.S01E10.srt", bytes: enc(srt(2)) },
      { name: "Show.S01E02.srt", bytes: enc(srt(2)) },
      { name: "Show.S01E02.srt", bytes: enc(srt(3)) },
    ]);
    expect(new Set(eps.map((e) => e.fileName))).toEqual(new Set(["Show.S01E02.srt", "Show.S01E02 (2).srt", "Show.S01E10.srt"]));
    expect(eps[2]!.fileName).toBe("Show.S01E10.srt");
    expect(new Set(eps.map((e) => e.id)).size).toBe(3);
  });
  it("oznacza pusty plik jako błąd", () => {
    expect(loadEpisodes([{ name: "a.srt", bytes: enc("nic") }])[0]!.error).toBeTruthy();
  });
  it("dokładanie plików nie zmienia kolejności istniejących, sortEpisodes ją przywraca", () => {
    const a = loadEpisodes([{ name: "S01E05.srt", bytes: enc(srt(1)) }]);
    const b = loadEpisodes([{ name: "S01E01.srt", bytes: enc(srt(1)) }], a);
    expect(b.map((e) => e.fileName)).toEqual(["S01E05.srt", "S01E01.srt"]);
    expect(sortEpisodes(b).map((e) => e.fileName)).toEqual(["S01E01.srt", "S01E05.srt"]);
  });
  it("nazwa wyjściowa i przenoszenie", () => {
    expect(outputFileName("Show.S01E01.srt")).toBe("Show.S01E01.pl.srt");
    expect(outputFileName("x.SRT")).toBe("x.pl.srt");
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 0, 5)).toEqual([1, 2, 3]);
  });
});

describe("zip", () => {
  it("zapisuje pliki w UTF-8", async () => {
    const bytes = await buildZip([{ name: "a.pl.srt", content: "zażółć gęślą jaźń" }]);
    const zip = await JSZip.loadAsync(bytes);
    expect(await zip.file("a.pl.srt")!.async("string")).toBe("zażółć gęślą jaźń");
  });
});

describe("sesja", () => {
  const eps = loadEpisodes([{ name: "S01E01.srt", bytes: enc(srt(2)) }]);
  it("ręczny glosariusz nie wywołuje modelu i dodaje wiersze streszczeń", async () => {
    const d = await draftGlossary({
      episodes: eps,
      user: {},
      mode: "manual",
      manualText: "Raven = Kruk | nie odmieniać\nAlfie: mężczyzna\nśmieci",
      extract: async () => {
        throw new Error("nie powinno być wywołane");
      },
    });
    expect(d.calls).toBe(0);
    expect(d.glossary.terms).toEqual([{ source: "Raven", target: "Kruk", note: "nie odmieniać" }]);
    expect(d.glossary.characters[0]!.name).toBe("Alfie");
    expect(d.ignored).toEqual(["śmieci"]);
    expect(d.glossary.episode_summaries.map((s) => s.episode)).toEqual(["S01E01"]);
  });
  it("tryb auto scala wynik modelu z wpisami użytkownika", async () => {
    const d = await draftGlossary({
      episodes: eps,
      user: {},
      mode: "auto",
      manualText: "Raven = Kruk",
      extract: async () => ({
        glossary: { series_summary: "s", characters: [], terms: [{ source: "Raven", target: "Wrona", note: "" }, { source: "Keep", target: "Twierdza", note: "" }], episode_summaries: [{ episode: "S01E01", summary: "x" }] },
        usage: {},
        model: "m",
      }),
    });
    expect(d.calls).toBe(1);
    expect(d.glossary.terms.map((t) => t.target)).toEqual(["Kruk", "Twierdza"]);
  });
  it("opcja nazw własnych dopisuje regułę do uwag", () => {
    expect(userContextWithOptions({ notes: "a" }, true).notes).toContain("proper names");
    expect(userContextWithOptions({ notes: "a" }, false).notes).toBe("a");
  });
  it("podsumowanie, niekompletne odcinki i wiersze podglądu", () => {
    const r: EpisodeResult = {
      entries: [{ text: "Linia 1", status: "ok" }, { text: "Line 2", status: "failed" }],
      failedBatches: [],
      cancelled: false,
      stats: emptyStats(),
    };
    const ep = eps[0]!;
    expect(summarizeEpisode(r, 2)).toMatchObject({ ok: 1, failed: 1, complete: false });
    expect([...incompleteEpisodeIds(eps, new Map([[ep.id, r]]))]).toEqual([ep.id]);
    expect(incompleteEpisodeIds(eps, new Map())).toEqual(new Set([ep.id]));
    const rows = previewRows(ep, r, []);
    expect(rows.map((x) => [x.index, x.source, x.translation])).toEqual([[1, "Line 1", "Linia 1"], [2, "Line 2", "Line 2"]]);
  });
});
