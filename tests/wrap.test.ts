import { describe, expect, it } from "vitest";
import { wrapEntryLines } from "../lib/srt";
import { assembleEntries } from "../lib/pipeline/assemble";
import { emptyStats, type EpisodeResult } from "../lib/pipeline/episode";

const vis = (s: string) => s.replace(/<[^>]+>/g, "").length;

describe("wrapEntryLines", () => {
  it("nie rusza wpisów mieszczących się w limitach", () => {
    expect(wrapEntryLines(["Krótka linia", "druga"])).toEqual(["Krótka linia", "druga"]);
  });
  it("dzieli długą linię na dwie zbliżone, woląc cięcie po przecinku", () => {
    const out = wrapEntryLines(["Nie wiem, czy to dobry pomysł, ale spróbujmy jeszcze raz"]);
    expect(out).toHaveLength(2);
    expect(out.every((l) => vis(l) <= 42)).toBe(true);
    expect(out[0]!.endsWith(",")).toBe(true);
  });
  it("scala trzy krótkie linie, jeśli mieszczą się w jednej", () => {
    expect(wrapEntryLines(["a", "b", "c"])).toEqual(["a b c"]);
  });
  it("zamyka i otwiera ponownie <i> przecięte łamaniem", () => {
    const out = wrapEntryLines(["<i>To jest bardzo długie zdanie szeptane w ciemności przez bohatera</i>"]);
    expect(out).toHaveLength(2);
    expect(out[0]!.endsWith("</i>")).toBe(true);
    expect(out[1]!.startsWith("<i>")).toBe(true);
    expect(out.every((l) => vis(l) <= 42)).toBe(true);
  });
  it("nie rusza dialogów z myślnikami ani wpisów, których nie da się zmieścić", () => {
    const dialog = ["- " + "a".repeat(45), "- b"];
    expect(wrapEntryLines(dialog)).toEqual(dialog);
    const huge = ["słowo ".repeat(30).trim()];
    expect(wrapEntryLines(huge)).toEqual(huge);
  });
});

describe("assembleEntries z łamaniem", () => {
  const src = [{ index: 1, start: "00:00:01,000", end: "00:00:04,000", lines: ["x"] }];
  const res = (status: "ok" | "failed"): EpisodeResult => ({
    entries: [{ text: "Nie wiem, czy to dobry pomysł, ale spróbujmy jeszcze raz", status }],
    failedBatches: [],
    cancelled: false,
    stats: emptyStats(),
  });
  it("łamie tylko na żądanie i tylko wpisy ok", () => {
    expect(assembleEntries(src, res("ok"))[0]!.lines).toHaveLength(1);
    expect(assembleEntries(src, res("ok"), { wrap: true })[0]!.lines).toHaveLength(2);
    expect(assembleEntries(src, res("failed"), { wrap: true })[0]!.lines).toHaveLength(1);
  });
});
