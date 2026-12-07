import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSrt, serializeSrt, decodeSrtBytes, extractTags, tagsMatch, timecodeToMs } from "../lib/srt";

const fixture = readFileSync(new URL("./fixtures/sample-crlf.srt", import.meta.url));
const fixtureText = new TextDecoder().decode(fixture);

describe("parseSrt / serializeSrt", () => {
  it("round-trip kanonicznego pliku jest bajt w bajt identyczny", () => {
    const { entries, warnings } = parseSrt(fixtureText);
    expect(warnings).toEqual([]);
    expect(entries).toHaveLength(4);
    expect(serializeSrt(entries)).toBe(fixtureText);
  });

  it("LF i CRLF dają te same wpisy; serializacja normalizuje końcówki", () => {
    const lf = fixtureText.replace(/\r\n/g, "\n");
    expect(parseSrt(lf).entries).toEqual(parseSrt(fixtureText).entries);
    expect(serializeSrt(parseSrt(lf).entries, { eol: "\n" })).toBe(lf);
    expect(serializeSrt(parseSrt(lf).entries)).toBe(fixtureText);
  });

  it("wpisy wielolinijkowe i tagi zostają nietknięte", () => {
    const { entries } = parseSrt(fixtureText);
    expect(entries[1]!.lines).toEqual(["<i>I told you I would.</i>", "Did you doubt me?"]);
    expect(entries[2]!.lines).toEqual(["{\\an8}[door creaks]"]);
    expect(entries[3]!.lines).toEqual(["♪ Lanterns in the rain ♪"]);
  });

  it("obsługuje BOM, puste linie na końcu i kropkę w timecodzie", () => {
    const src = "﻿1\n00:00:01.000 --> 00:00:02.000\nHi\n\n\n\n";
    const { entries, warnings } = parseSrt(src);
    expect(warnings).toEqual([]);
    expect(entries[0]).toMatchObject({ index: 1, start: "00:00:01.000", end: "00:00:02.000", lines: ["Hi"] });
    expect(serializeSrt(entries, { eol: "\n" })).toBe("1\n00:00:01.000 --> 00:00:02.000\nHi\n");
  });

  it("nigdy nie zmienia timecodów (zachowuje oryginalny zapis)", () => {
    const src = "1\n0:0:1,5 --> 00:00:02,000\nx\n";
    // Nietypowy zapis bez zer nie pasuje do wzorca, więc nie jest cicho "naprawiany".
    expect(parseSrt(src).entries).toHaveLength(0);
    const ok = "7\n00:00:01,5 --> 00:00:02,25\nx\n";
    const e = parseSrt(ok).entries[0]!;
    expect([e.start, e.end]).toEqual(["00:00:01,5", "00:00:02,25"]);
  });

  it("zachowuje ogon po timecodzie", () => {
    const src = "1\n00:00:01,000 --> 00:00:02,000 X1:10 X2:20\nHi\n";
    const { entries } = parseSrt(src);
    expect(entries[0]!.timingSuffix).toBe(" X1:10 X2:20");
    expect(serializeSrt(entries, { eol: "\n" })).toBe(src);
  });

  it("brakujący indeks: nadaje pozycję i ostrzega", () => {
    const src = "00:00:01,000 --> 00:00:02,000\nHi\n\n2\n00:00:03,000 --> 00:00:04,000\nYo\n";
    const { entries, warnings } = parseSrt(src);
    expect(entries.map((e) => e.index)).toEqual([1, 2]);
    expect(warnings.map((w) => w.code)).toEqual(["missing-index"]);
  });

  it("zduplikowane indeksy są zachowane z ostrzeżeniem", () => {
    const src = "1\n00:00:01,000 --> 00:00:02,000\nA\n\n1\n00:00:03,000 --> 00:00:04,000\nB\n";
    const { entries, warnings } = parseSrt(src);
    expect(entries.map((e) => e.index)).toEqual([1, 1]);
    expect(warnings.map((w) => w.code)).toContain("duplicate-index");
  });

  it("pusty wpis tekstowy: ostrzeżenie i brak gubienia kolejnych wpisów", () => {
    const src = "1\n00:00:01,000 --> 00:00:02,000\n\n2\n00:00:03,000 --> 00:00:04,000\nB\n";
    const { entries, warnings } = parseSrt(src);
    expect(entries).toHaveLength(2);
    expect(entries[0]!.lines).toEqual([]);
    expect(warnings.map((w) => w.code)).toContain("empty-text");
  });

  it("nierozpoznane linie są pomijane z ostrzeżeniem", () => {
    const src = "garbage\n1\n00:00:01,000 --> 00:00:02,000\nA\n";
    const { entries, warnings } = parseSrt(src);
    expect(entries).toHaveLength(1);
    expect(warnings[0]!.code).toBe("skipped-line");
  });

  it("pusty plik", () => {
    expect(parseSrt("")).toEqual({ entries: [], warnings: [] });
    expect(serializeSrt([])).toBe("");
  });
});

describe("decodeSrtBytes", () => {
  const enc = new TextEncoder();
  it("UTF-8 bez BOM", () => {
    expect(decodeSrtBytes(enc.encode("zażółć")).encoding).toBe("utf-8");
  });
  it("UTF-8 z BOM: BOM usunięty", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode("zażółć")]);
    const d = decodeSrtBytes(bytes);
    expect(d).toMatchObject({ text: "zażółć", encoding: "utf-8", hadBom: true });
  });
  it("Windows-1250 jako fallback", () => {
    const map: Record<string, number> = {
      ą: 0xb9, ć: 0xe6, ę: 0xea, ł: 0xb3, ń: 0xf1, ó: 0xf3, ś: 0x9c, ź: 0x9f, ż: 0xbf,
    };
    const bytes = Uint8Array.from([..."zażółć gęślą jaźń"].map((c) => map[c] ?? c.charCodeAt(0)));
    const d = decodeSrtBytes(bytes);
    expect(d.encoding).toBe("windows-1250");
    expect(d.text).toBe("zażółć gęślą jaźń");
  });
  it("UTF-16LE z BOM", () => {
    const body = "Hi";
    const bytes = new Uint8Array([0xff, 0xfe, ...[...body].flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeSrtBytes(bytes)).toMatchObject({ text: "Hi", encoding: "utf-16le" });
  });
});

describe("tagi i czas", () => {
  it("wykrywa tagi HTML i ASS", () => {
    expect(extractTags("{\\an8}<i>Hi</i> <b>x</b>")).toEqual(["{\\an8}", "<i>", "</i>", "<b>", "</b>"]);
  });
  it("tagsMatch porównuje liczbę i rodzaj", () => {
    expect(tagsMatch("<i>Hi</i>", "<i>Cześć</i>")).toBe(true);
    expect(tagsMatch("<i>Hi</i>", "<i>Cześć")).toBe(false);
    expect(tagsMatch("{\\an8}Hi", "Cześć")).toBe(false);
  });
  it("timecodeToMs", () => {
    expect(timecodeToMs("01:02:03,004")).toBe(3723004);
    expect(timecodeToMs("00:00:01.5")).toBe(1500);
    expect(timecodeToMs("bad")).toBeNaN();
  });
});
