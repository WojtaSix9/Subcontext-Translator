import { describe, expect, it } from "vitest";
import { fromSaved, summarizeSaved, toSaved } from "@/lib/app/persist";
import { translateEpisode, EPISODE_DEFAULTS, type EpisodeResult } from "@/lib/pipeline/episode";
import type { SrtEntry } from "@/lib/srt";

const ep = (n: number): SrtEntry[] =>
  Array.from({ length: n }, (_, i) => ({ index: i + 1, start: "00:00:01,000", end: "00:00:02,000", lines: [`Line ${i}`] }));

const base = {
  episodes: [{ id: "S01E01", fileName: "S01E01.srt", entries: ep(3), encoding: "utf-8" as never, warnings: [], detectedBy: "sxxexx" as never }],
  context: { title: "", tone: "", addressForm: "", notes: "", keepProperNames: true },
  mode: "auto" as const,
  manualText: "",
  concurrency: 3,
  autoWrap: false,
  glossary: null,
  draft: null,
};

describe("zapis postępu", () => {
  it("round-trip przez serializację zachowuje wyniki (Map) i nie zawiera klucza", () => {
    const r: EpisodeResult = { entries: [{ text: "Linia", status: "ok" }], failedBatches: [], cancelled: false, stats: { calls: 1, validationRetries: 0, splits: 0, backoffWaits: 0, usage: {}, notices: [] } };
    const saved = toSaved({ ...base, results: new Map([["S01E01", r]]), now: 5 });
    expect(JSON.stringify(saved)).not.toMatch(/apiKey/i);
    const back = fromSaved(JSON.parse(JSON.stringify(saved)))!;
    expect(back.results.get("S01E01")).toEqual(r);
    expect(back.savedAt).toBe(5);
  });

  it("odrzuca uszkodzony zapis, inną wersję i pusty zapis", () => {
    expect(fromSaved(null)).toBeNull();
    expect(fromSaved({ version: 999 })).toBeNull();
    expect(fromSaved({ ...toSaved({ ...base, results: new Map() }), version: 0 })).toBeNull();
    expect(fromSaved(toSaved({ ...base, episodes: [], results: new Map() }))).toBeNull();
  });

  it("podsumowanie liczy gotowe wpisy", () => {
    const r: EpisodeResult = {
      entries: [{ text: "a", status: "ok" }, { text: "b", status: "failed" }, { text: "", status: "pending" }],
      failedBatches: [], cancelled: false, stats: { calls: 1, validationRetries: 0, splits: 0, backoffWaits: 0, usage: {}, notices: [] },
    };
    const s = summarizeSaved(fromSaved(toSaved({ ...base, results: new Map([["S01E01", r]]) }))!);
    expect(s).toMatchObject({ episodes: 1, entries: 3, doneEntries: 1 });
  });
});

describe("punkty kontrolne", () => {
  it("translateEpisode zgłasza wynik częściowy po każdej paczce, a wznowienie pomija gotowe", async () => {
    const entries = ep(5);
    const snaps: EpisodeResult[] = [];
    let calls = 0;
    const translate = async (req: { entries: { id: number }[] }) => {
      calls++;
      return { entries: req.entries.map((e) => ({ id: e.id, text: `PL ${e.id}` })), usage: {}, model: "m" };
    };
    const opts = { translate: translate as never, targetLanguage: "Polish", context: {} as never, contextBefore: EPISODE_DEFAULTS.contextBefore, contextAfter: EPISODE_DEFAULTS.contextAfter, budget: { maxEntries: 2, maxChars: 10_000 } };
    const full = await translateEpisode(entries, { ...opts, onCheckpoint: (r) => snaps.push(r) });
    expect(snaps).toHaveLength(3);
    expect(snaps[0]!.entries.filter((e) => e.status === "ok")).toHaveLength(2);
    expect(snaps[1]!.entries.filter((e) => e.status === "ok")).toHaveLength(4);
    expect(full.entries.every((e) => e.status === "ok")).toBe(true);
    // wznowienie od zapisu po 1. paczce: tłumaczy tylko 2 pozostałe paczki
    calls = 0;
    const resumed = await translateEpisode(entries, { ...opts, previous: snaps[0] });
    expect(calls).toBe(2);
    expect(resumed.entries.every((e) => e.status === "ok")).toBe(true);
  });
});
