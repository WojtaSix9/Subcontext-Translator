import { describe, expect, it } from "vitest";
import { entryWarnings, errorsToHint, validateBatch } from "../lib/validate";

const sent = [
  { id: 0, text: "<i>Hello there.</i>" },
  { id: 1, text: "{\\an8}Run!" },
  { id: 2, text: "Plain." },
];

describe("validateBatch", () => {
  it("akceptuje poprawną odpowiedź", () => {
    const got = [
      { id: 0, text: "<i>Cześć.</i>" },
      { id: 1, text: "{\\an8}Uciekaj!" },
      { id: 2, text: "Zwykły." },
    ];
    expect(validateBatch(sent, got)).toEqual({ ok: true, errors: [] });
  });
  it("wykrywa brakujące, dodatkowe i zduplikowane id", () => {
    const v = validateBatch(sent, [{ id: 0, text: "<i>a</i>" }, { id: 0, text: "<i>a</i>" }, { id: 9, text: "x" }]);
    expect(v.ok).toBe(false);
    expect(v.errors.join(" ")).toMatch(/Duplicate ids/);
    expect(v.errors.join(" ")).toMatch(/Missing ids in output: 1, 2/);
    expect(v.errors.join(" ")).toMatch(/Unexpected ids in output: 9/);
  });
  it("wykrywa zmienioną kolejność", () => {
    const v = validateBatch(sent, [
      { id: 1, text: "{\\an8}b" },
      { id: 0, text: "<i>a</i>" },
      { id: 2, text: "c" },
    ]);
    expect(v.errors).toEqual(["Output entries are not in the same order as the input."]);
  });
  it("puste tłumaczenie niepustego źródła to błąd, puste źródło może być puste", () => {
    expect(validateBatch([{ id: 0, text: "Hi" }], [{ id: 0, text: "  " }]).errors[0]).toMatch(/empty/);
    expect(validateBatch([{ id: 0, text: "" }], [{ id: 0, text: "" }]).ok).toBe(true);
  });
  it("niezgodne tagi to błąd", () => {
    const v = validateBatch(sent, [
      { id: 0, text: "<i>Cześć." },
      { id: 1, text: "Uciekaj!" },
      { id: 2, text: "Zwykły." },
    ]);
    expect(v.errors).toHaveLength(2);
    expect(v.errors[0]).toMatch(/Entry 0: formatting tags differ/);
  });
  it("errorsToHint mieści się w limicie", () => {
    const hint = errorsToHint(Array.from({ length: 50 }, (_, i) => `Entry ${i}: translation is empty.`));
    expect(hint.length).toBeLessThanOrEqual(480);
  });
});

describe("entryWarnings", () => {
  const base = { sourceText: "x", start: "00:00:01,000", end: "00:00:03,000" };
  it("brak ostrzeżeń dla zwykłego wpisu", () => {
    expect(entryWarnings({ ...base, translatedLines: ["Krótka linia."] })).toEqual([]);
  });
  it("długa linia i za dużo linii (tagi nie liczą się do długości)", () => {
    const long = "a".repeat(43);
    const w = entryWarnings({ ...base, translatedLines: [`<i>${long}</i>`, "b", "c"] }).map((x) => x.code);
    expect(w).toContain("line-too-long");
    expect(w).toContain("too-many-lines");
    expect(entryWarnings({ ...base, end: "00:00:05,000", translatedLines: [`<i>${"a".repeat(42)}</i>`] })).toEqual([]);
  });
  it("prędkość czytania z timecodów", () => {
    // Oryginał krótki i wolny, tłumaczenie 25 zn./s = ponad limit i wyraźnie szybsze od oryginału.
    const w = entryWarnings({ ...base, sourceText: "short one", end: "00:00:02,000", translatedLines: ["a".repeat(25), "a".repeat(25)] });
    expect(w.map((x) => x.code)).toEqual(["reading-speed"]);
  });
  it("prędkość czytania: bez alarmu, gdy oryginał jest równie szybki", () => {
    const fast = "x".repeat(46);
    expect(entryWarnings({ ...base, sourceText: fast, end: "00:00:02,000", translatedLines: ["a".repeat(24), "a".repeat(24)] })).toEqual([]);
  });
  it("glosariusz: odmiana nie daje fałszywego alarmu, brak terminu tak", () => {
    const terms = [{ source: "Raven", target: "Kruk" }];
    const ok = entryWarnings({ ...base, sourceText: "The Raven flies", translatedLines: ["Kruka widać."], terms });
    expect(ok).toEqual([]);
    const bad = entryWarnings({ ...base, sourceText: "The Raven flies", translatedLines: ["Ptak leci."], terms });
    expect(bad.map((x) => x.code)).toEqual(["glossary-missing"]);
    expect(entryWarnings({ ...base, sourceText: "Nothing", translatedLines: ["Ptak."], terms })).toEqual([]);
  });
});
