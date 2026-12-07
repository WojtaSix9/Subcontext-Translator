import { describe, expect, it } from "vitest";
import { alignEntries, compareStats, wordDiff } from "@/lib/app/compare";
import { addCall, pacificDay } from "@/lib/app/usage";
import type { SrtEntry } from "@/lib/srt";

const e = (index: number, sec: number, ...lines: string[]): SrtEntry => ({
  index,
  start: `00:00:${String(sec).padStart(2, "0")},000`,
  end: `00:00:${String(sec).padStart(2, "0")},900`,
  lines,
});

describe("porównywanie napisów", () => {
  it("łączy po timecodach i liczy identyczne/różne", () => {
    const a = [e(1, 1, "Cześć"), e(2, 2, "Jak się masz?"), e(3, 3, "Tak")];
    const b = [e(1, 1, "Cześć"), e(2, 2, "Co słychać?"), e(3, 3, "Tak")];
    const rows = alignEntries(a, b);
    expect(rows.map((r) => r.same)).toEqual([true, false, true]);
    expect(compareStats(rows)).toEqual({ total: 3, identical: 2, different: 1, onlyA: 0, onlyB: 0 });
  });

  it("wpis tylko po jednej stronie jest oznaczony, bez zgadywania", () => {
    const a = [e(1, 1, "A"), e(2, 2, "B")];
    const b = [e(1, 1, "A"), e(2, 5, "B")];
    const rows = alignEntries(a, b);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.missing)).toEqual([undefined, "b", "a"]);
    expect(compareStats(rows)).toMatchObject({ onlyA: 1, onlyB: 1, identical: 1 });
  });

  it("te same timecody dwa razy nie zlewają się w jeden wpis", () => {
    const a = [e(1, 1, "x"), e(2, 1, "y")];
    const b = [e(1, 1, "x"), e(2, 1, "z")];
    const rows = alignEntries(a, b);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.same)).toEqual([true, false]);
  });

  it("opcjonalny oryginał dołącza się po timecodzie", () => {
    const rows = alignEntries([e(1, 1, "Cześć")], [e(1, 1, "Hej")], [e(1, 1, "Hello")]);
    expect(rows[0]!.ref).toBe("Hello");
  });

  it("różnice słów: zmienione słowa oznaczone po obu stronach, reszta nie", () => {
    const d = wordDiff("Jak się masz dzisiaj?", "Jak się czujesz dzisiaj?");
    expect(d.a.filter((s) => s.changed).map((s) => s.text.trim())).toEqual(["masz"]);
    expect(d.b.filter((s) => s.changed).map((s) => s.text.trim())).toEqual(["czujesz"]);
    expect(d.a.map((s) => s.text).join("")).toBe("Jak się masz dzisiaj?");
    expect(d.b.map((s) => s.text).join("")).toBe("Jak się czujesz dzisiaj?");
  });

  it("wordDiff dla identycznych tekstów nie zaznacza nic", () => {
    expect(wordDiff("a b", "a b").a.every((s) => !s.changed)).toBe(true);
  });
});

describe("licznik użycia", () => {
  it("dolicza per model i zeruje się w nowym dniu", () => {
    const d1 = addCall(null, "m", "2026-12-07");
    const d2 = addCall(d1, "m", "2026-12-07");
    const d3 = addCall(d2, "n", "2026-12-07");
    expect(d3.calls).toEqual({ m: 2, n: 1 });
    expect(addCall(d3, "m", "2026-12-08").calls).toEqual({ m: 1 });
  });
  it("dzień pacyficzny to data YYYY-MM-DD", () => {
    expect(pacificDay(new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-06");
  });
});
