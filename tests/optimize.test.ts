import { describe, expect, it } from "vitest";
import type { SrtEntry } from "../lib/srt";
import { makeBudgetBatches } from "../lib/pipeline/batch";
import { estimateCalls } from "../lib/pipeline/estimate";
import { mergeUserGlossary, parseUserGlossary } from "../lib/pipeline/userGlossary";

const mk = (n: number, len = 10): SrtEntry[] =>
  Array.from({ length: n }, (_, i) => ({ index: i + 1, start: "00:00:00,000", end: "00:00:01,000", lines: ["x".repeat(len)] }));

describe("makeBudgetBatches", () => {
  it("dzieli po liczbie wpisów", () => {
    expect(makeBudgetBatches(mk(10), { maxEntries: 4, maxChars: 1e9 })).toEqual([
      { from: 0, to: 4 }, { from: 4, to: 8 }, { from: 8, to: 10 },
    ]);
  });
  it("dzieli po rozmiarze tekstu (11 znaków na wpis wliczając separator)", () => {
    expect(makeBudgetBatches(mk(10), { maxEntries: 100, maxChars: 33 })).toEqual([
      { from: 0, to: 3 }, { from: 3, to: 6 }, { from: 6, to: 9 }, { from: 9, to: 10 },
    ]);
  });
  it("pojedynczy wpis większy niż limit trafia sam do paczki; pusty plik = brak paczek", () => {
    expect(makeBudgetBatches(mk(2, 500), { maxEntries: 100, maxChars: 100 })).toEqual([{ from: 0, to: 1 }, { from: 1, to: 2 }]);
    expect(makeBudgetBatches([], { maxEntries: 5, maxChars: 5 })).toEqual([]);
  });
  it("pokrywa wszystkie wpisy bez dziur i nakładania", () => {
    const b = makeBudgetBatches(mk(777, 33), { maxEntries: 200, maxChars: 4000 });
    expect(b[0]!.from).toBe(0);
    expect(b.at(-1)!.to).toBe(777);
    b.slice(1).forEach((x, i) => expect(x.from).toBe(b[i]!.to));
  });
});

describe("estimateCalls", () => {
  it("odcinek ~780 wpisów po ~33 znaki: kilka zapytań zamiast ~20", () => {
    const ep = mk(780, 33);
    const e = estimateCalls([ep, ep, ep], { glossary: "none" });
    expect(e.perEpisode.every((n) => n >= 2 && n <= 5)).toBe(true);
    expect(e.total).toBe(e.translate);
    expect(estimateCalls([ep], { glossary: "auto" }).glossary).toBe(1);
  });
  it("glosariusz automatyczny ponad budżetem liczony per odcinek", () => {
    const ep = mk(100, 33);
    expect(estimateCalls([ep, ep, ep], { glossary: "auto", maxGlossaryChars: 4000 }).glossary).toBe(3);
  });
});

describe("glosariusz użytkownika", () => {
  it("parsuje terminy, postacie, komentarze i ignoruje śmieci", () => {
    const r = parseUserGlossary(`# nagłówek
Raven = Kruk
Captain Blighty -> Kapitan Blighty | nie odmieniać
Wayne Enterprises => Wayne Enterprises
Alfie: mężczyzna, do Marthy na ty
bez separatora
= puste
`);
    expect(r.terms).toEqual([
      { source: "Raven", target: "Kruk", note: "" },
      { source: "Captain Blighty", target: "Kapitan Blighty", note: "nie odmieniać" },
      { source: "Wayne Enterprises", target: "Wayne Enterprises", note: "" },
    ]);
    expect(r.characters).toEqual([{ name: "Alfie", notes: "mężczyzna, do Marthy na ty", address_forms: "" }]);
    expect(r.ignored).toEqual(["bez separatora", "= puste"]);
  });
  it("wpisy użytkownika wygrywają z automatycznymi; streszczenie od użytkownika", () => {
    const auto = {
      series_summary: "auto",
      characters: [{ name: "alfie", notes: "auto", address_forms: "ty" }, { name: "Bet", notes: "b", address_forms: "" }],
      terms: [{ source: "raven", target: "Ptak", note: "" }, { source: "Pdubs", target: "PWE", note: "" }],
      episode_summaries: [{ episode: "E1", summary: "s" }],
    };
    const user = parseUserGlossary("Raven = Kruk\nAlfie: najemnik");
    const m = mergeUserGlossary(auto, user, "Moje streszczenie");
    expect(m.series_summary).toBe("Moje streszczenie");
    expect(m.terms.map((t) => `${t.source}=${t.target}`)).toEqual(["Raven=Kruk", "Pdubs=PWE"]);
    expect(m.characters.map((c) => c.name)).toEqual(["Alfie", "Bet"]);
    expect(m.episode_summaries).toHaveLength(1);
    expect(mergeUserGlossary(null, user).terms).toHaveLength(1);
  });
});

describe("spójność limitów API z domyślnym budżetem paczki", () => {
  it("domyślna paczka mieści się w schemacie żądania", async () => {
    const { DEFAULT_BUDGET } = await import("@/lib/pipeline/batch");
    const { MAX_ENTRIES_PER_BATCH, TranslateRequestSchema } = await import("@/lib/llm/schemas");
    expect(DEFAULT_BUDGET.maxEntries).toBeLessThanOrEqual(MAX_ENTRIES_PER_BATCH);
    const entries = Array.from({ length: DEFAULT_BUDGET.maxEntries }, (_, i) => ({ id: i, text: "x" }));
    expect(TranslateRequestSchema.safeParse({ entries }).success).toBe(true);
  });
});
