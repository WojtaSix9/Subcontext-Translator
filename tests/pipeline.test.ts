import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../lib/llm/errors";
import type { Glossary } from "../lib/llm/schemas";
import type { SrtEntry } from "../lib/srt";
import { assembleEntries, reportEpisode } from "../lib/pipeline/assemble";
import { createHttpExtract, createHttpTranslate } from "../lib/pipeline/client";
import { translateEpisode } from "../lib/pipeline/episode";
import { buildGlossary, episodeText, freezeGlossary, mergeGlossaries } from "../lib/pipeline/glossary";
import { runPool } from "../lib/pipeline/pool";
import type { TranslateFn } from "../lib/pipeline/repair";
import { contextFor, translateSeason } from "../lib/pipeline/season";

const mk = (n: number, prefix = "L"): SrtEntry[] =>
  Array.from({ length: n }, (_, i) => ({
    index: i + 1,
    start: `00:00:${String(i).padStart(2, "0")},000`,
    end: `00:00:${String(i).padStart(2, "0")},900`,
    lines: [`${prefix}${i}`],
  }));
const echo: TranslateFn = async (r) => ({
  entries: r.entries.map((e) => ({ id: e.id, text: `PL ${e.text}` })),
  usage: { inputTokens: 1, outputTokens: 1 },
  model: "m",
});
const noWait = { backoff: { sleep: async () => {}, random: () => 0 } };
const emptyGlossary: Glossary = { series_summary: "S", characters: [], terms: [], episode_summaries: [] };

describe("runPool", () => {
  it("nie przekracza limitu współbieżności i obsługuje wszystkie elementy", async () => {
    let active = 0, peak = 0;
    const seen: number[] = [];
    await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (x) => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      seen.push(x); active--;
    });
    expect(peak).toBe(3);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("translateEpisode (okno kroczące)", () => {
  it("paczki sekwencyjnie; kontekst: 5 poprzednich z tłumaczeniem, 3 następne tylko źródło", async () => {
    const calls: { ids: number[]; before: unknown[]; after: unknown[] }[] = [];
    const fn: TranslateFn = async (r) => {
      calls.push({ ids: r.entries.map((e) => e.id), before: r.before, after: r.after });
      return echo(r);
    };
    const res = await translateEpisode(mk(10), {
      translate: fn, targetLanguage: "Polish", context: {}, budget: { maxEntries: 4 }, contextBefore: 5, contextAfter: 3, repair: noWait,
    });
    expect(calls.map((c) => c.ids)).toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [8, 9]]);
    expect(calls[0]!.before).toEqual([]);
    expect(calls[0]!.after).toEqual([{ id: 4, source: "L4" }, { id: 5, source: "L5" }, { id: 6, source: "L6" }]);
    expect(calls[1]!.before).toEqual([0, 1, 2, 3].map((i) => ({ id: i, source: `L${i}`, translation: `PL L${i}` })).slice(-4));
    expect((calls[2]!.before as { id: number }[]).map((b) => b.id)).toEqual([3, 4, 5, 6, 7]);
    expect(calls[2]!.after).toEqual([]);
    expect(res.entries.every((e) => e.status === "ok")).toBe(true);
    expect(res.stats.calls).toBe(3);
  });

  it("nieudana paczka nie zatrzymuje odcinka; ponowienie robi tylko brakujące paczki", async () => {
    let failMiddle = true;
    const fn = vi.fn<TranslateFn>(async (r) => {
      if (failMiddle && r.entries[0]!.id === 4) throw new ProviderError("overloaded", "503");
      return echo(r);
    });
    const opts = { translate: fn, targetLanguage: "Polish", context: {}, budget: { maxEntries: 4 }, contextBefore: 5, contextAfter: 3 };
    const first = await translateEpisode(mk(10), { ...opts, repair: { backoff: { maxAttempts: 2, sleep: async () => {}, random: () => 0 } } });
    expect(first.failedBatches).toEqual([{ from: 4, to: 8, kind: "overloaded", message: "503" }]);
    expect(first.entries.map((e) => e.status)).toEqual([
      "ok", "ok", "ok", "ok", "failed", "failed", "failed", "failed", "ok", "ok",
    ]);
    expect(first.entries[4]!.text).toBe("L4"); // oryginał jako zastępczy tekst

    failMiddle = false;
    fn.mockClear();
    const second = await translateEpisode(mk(10), { ...opts, repair: noWait, previous: first });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(second.failedBatches).toEqual([]);
    expect(second.entries.every((e) => e.status === "ok")).toBe(true);
    // Kontekst "before" ponowionej paczki zawiera tłumaczenia z pierwszego przebiegu.
    expect(fn.mock.calls[0]![0].before.at(-1)).toEqual({ id: 3, source: "L3", translation: "PL L3" });
  });

  it("anulowanie zatrzymuje po bieżącej paczce i zgłasza cancelled", async () => {
    const ac = new AbortController();
    const fn: TranslateFn = async (r) => {
      ac.abort();
      return echo(r);
    };
    const res = await translateEpisode(mk(10), {
      translate: fn, targetLanguage: "Polish", context: {}, budget: { maxEntries: 4 }, contextBefore: 5, contextAfter: 3, repair: noWait, signal: ac.signal,
    });
    expect(res.cancelled).toBe(true);
    expect(res.entries.map((e) => e.status)).toEqual([...Array(4).fill("ok"), ...Array(6).fill("pending")]);
  });

  it("błąd krytyczny (limit dzienny) zatrzymuje odcinek bez wywoływania kolejnych paczek", async () => {
    const fn = vi.fn<TranslateFn>(async (r) => {
      if (r.entries[0]!.id === 4) throw new ProviderError("quota-exhausted", "limit dzienny");
      return echo(r);
    });
    const res = await translateEpisode(mk(12), {
      translate: fn, targetLanguage: "Polish", context: {}, budget: { maxEntries: 4 }, contextBefore: 5, contextAfter: 3, repair: noWait,
    });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(res.fatal).toEqual({ kind: "quota-exhausted", message: "limit dzienny" });
    expect(res.entries.map((e) => e.status)).toEqual([
      ...Array(4).fill("ok"), ...Array(4).fill("failed"), ...Array(4).fill("pending"),
    ]);
  });

  it("raportuje postęp", async () => {
    const seen: number[] = [];
    await translateEpisode(mk(6), {
      translate: echo, targetLanguage: "Polish", context: {}, budget: { maxEntries: 3 }, contextBefore: 5, contextAfter: 3, repair: noWait,
      onProgress: (p) => seen.push(p.doneEntries),
    });
    expect(seen).toEqual([3, 6]);
  });
});

describe("translateSeason", () => {
  const glossary = freezeGlossary({
    series_summary: "Serial o X.",
    characters: [{ name: "Alfie", notes: "m", address_forms: "ty" }],
    terms: [{ source: "Raven", target: "Kruk", note: "" }],
    episode_summaries: [
      { episode: "S01E01", summary: "Streszczenie 1" },
      { episode: "S01E02", summary: "Streszczenie 2" },
    ],
  });
  const eps = [
    { id: "S01E01", entries: mk(3, "A") },
    { id: "S01E02", entries: mk(3, "B") },
    { id: "S01E03", entries: mk(3, "C") },
  ];

  it("kontekst odcinka: zamrożony glosariusz + streszczenie poprzedniego odcinka", () => {
    expect(contextFor(0, eps, { title: "T" }, glossary).previousEpisodeSummary).toBeUndefined();
    const c = contextFor(2, eps, { title: "T" }, glossary);
    expect(c).toMatchObject({ title: "T", seriesSummary: "Serial o X.", previousEpisodeSummary: "Streszczenie 2" });
    expect(c.terms).toEqual([{ source: "Raven", target: "Kruk", note: "" }]);
  });

  it("zamrożony glosariusz jest niemutowalny", () => {
    expect(() => {
      (glossary.terms as { source: string }[])[0]!.source = "x";
    }).toThrow();
    expect(() => (glossary.terms as unknown[]).push({})).toThrow();
  });

  it("odcinki równolegle (max concurrency), wszystkie przetłumaczone", async () => {
    let active = 0, peak = 0;
    const fn: TranslateFn = async (r) => {
      active++; peak = Math.max(peak, active);
      await new Promise((res) => setTimeout(res, 10));
      active--;
      return echo(r);
    };
    const four = [...eps, { id: "S01E04", entries: mk(3, "D") }];
    const out = await translateSeason(four, {
      translate: fn, targetLanguage: "Polish", user: {}, glossary, concurrency: 3, budget: { maxEntries: 40 }, repair: noWait,
    });
    expect(peak).toBe(3);
    expect([...out.keys()].sort()).toEqual(["S01E01", "S01E02", "S01E03", "S01E04"]);
    expect(out.get("S01E03")!.entries.map((e) => e.text)).toEqual(["PL C0", "PL C1", "PL C2"]);
  });

  it("błąd krytyczny w jednym odcinku zatrzymuje cały sezon", async () => {
    const fn = vi.fn<TranslateFn>(async () => {
      throw new ProviderError("quota-exhausted", "limit dzienny");
    });
    const many = Array.from({ length: 6 }, (_, i) => ({ id: `E${i}`, entries: mk(100) }));
    const out = await translateSeason(many, {
      translate: fn, targetLanguage: "Polish", user: {}, glossary, concurrency: 2, budget: { maxEntries: 10 }, repair: noWait,
    });
    // Każdy z 2 równoległych odcinków zdążył wykonać najwyżej jedną paczkę; reszta nie startowała.
    expect(fn.mock.calls.length).toBeLessThanOrEqual(4);
    expect([...out.values()].some((r) => r.fatal)).toBe(true);
    expect(out.size).toBeLessThan(6 + 1);
  });

  it("only: ponawia wybrane odcinki", async () => {
    const fn = vi.fn(echo);
    const out = await translateSeason(eps, {
      translate: fn, targetLanguage: "Polish", user: {}, glossary, concurrency: 2, budget: { maxEntries: 40 }, repair: noWait, only: new Set(["S01E02"]),
    });
    expect([...out.keys()]).toEqual(["S01E02"]);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("glosariusz", () => {
  const g = (over: Partial<Glossary>): Glossary => ({ ...emptyGlossary, ...over });
  it("scalanie: terminy po source (pierwszy wygrywa), postacie po name, streszczenia bez duplikatów", () => {
    const merged = mergeGlossaries([
      g({
        series_summary: "A",
        characters: [{ name: "Alfie", notes: "mężczyzna", address_forms: "ty do Martha" }],
        terms: [{ source: "Raven", target: "Kruk", note: "" }],
        episode_summaries: [{ episode: "E1", summary: "s1" }],
      }),
      g({
        series_summary: "B",
        characters: [{ name: "alfie", notes: "najemnik", address_forms: "ty do Martha" }],
        terms: [{ source: "raven", target: "Ptak", note: "" }, { source: "Wayne", target: "Wayne", note: "" }],
        episode_summaries: [{ episode: "E1", summary: "inne" }, { episode: "E2", summary: "s2" }],
      }),
    ]);
    expect(merged.series_summary).toBe("A");
    expect(merged.characters).toEqual([{ name: "Alfie", notes: "mężczyzna; najemnik", address_forms: "ty do Martha" }]);
    expect(merged.terms.map((t) => [t.source, t.target])).toEqual([["Raven", "Kruk"], ["Wayne", "Wayne"]]);
    expect(merged.episode_summaries).toEqual([{ episode: "E1", summary: "s1" }, { episode: "E2", summary: "s2" }]);
  });

  const extractOf = (log: string[][]) => async (input: { episodes: { episode: string }[] }) => {
    log.push(input.episodes.map((e) => e.episode));
    return {
      glossary: g({ episode_summaries: input.episodes.map((e) => ({ episode: e.episode, summary: `sum ${e.episode}` })) }),
      usage: { inputTokens: 10 },
      model: "m",
    };
  };

  it("mieści się w budżecie: jedno wywołanie z całym sezonem", async () => {
    const log: string[][] = [];
    const r = await buildGlossary(extractOf(log) as never, {
      targetLanguage: "Polish", context: {},
      episodes: [{ episode: "E1", text: "aaa" }, { episode: "E2", text: "bbb" }],
    }, { maxCharsPerCall: 100, backoff: noWait.backoff });
    expect(r.mode).toBe("single");
    expect(log).toEqual([["E1", "E2"]]);
  });

  it("przekracza budżet: ekstrakcja per odcinek + scalenie", async () => {
    const log: string[][] = [];
    const r = await buildGlossary(extractOf(log) as never, {
      targetLanguage: "Polish", context: {},
      episodes: [{ episode: "E1", text: "a".repeat(60) }, { episode: "E2", text: "b".repeat(60) }],
    }, { maxCharsPerCall: 100, backoff: noWait.backoff });
    expect(r.mode).toBe("per-episode");
    expect(log.sort()).toEqual([["E1"], ["E2"]]);
    expect(r.glossary.episode_summaries.map((s) => s.episode)).toEqual(["E1", "E2"]);
    expect(r.usage.inputTokens).toBe(20);
  });

  it("zbyt długi odcinek jest dzielony po liniach", async () => {
    const log: string[][] = [];
    const text = Array.from({ length: 10 }, () => "x".repeat(30)).join("\n");
    const r = await buildGlossary(extractOf(log) as never, {
      targetLanguage: "Polish", context: {}, episodes: [{ episode: "E1", text }],
    }, { maxCharsPerCall: 100, backoff: noWait.backoff });
    expect(r.calls).toBeGreaterThan(1);
    expect(r.glossary.episode_summaries).toHaveLength(1);
  });

  it("ponawia przejściowe błędy ekstrakcji", async () => {
    let n = 0;
    const extract = async () => {
      if (n++ === 0) throw new ProviderError("rate-limit", "429", 10);
      return { glossary: emptyGlossary, usage: {}, model: "m" };
    };
    const r = await buildGlossary(extract as never, { targetLanguage: "Polish", context: {}, episodes: [{ episode: "E1", text: "a" }] }, { backoff: noWait.backoff });
    expect(r.calls).toBe(2);
  });

  it("episodeText: bez tagów, numerów i pustych wpisów", () => {
    const e: SrtEntry[] = [
      { index: 1, start: "a", end: "b", lines: ["<i>Hello</i>", "there"] },
      { index: 2, start: "a", end: "b", lines: [] },
      { index: 3, start: "a", end: "b", lines: ["{\\an8}Bye"] },
    ];
    expect(episodeText(e)).toBe("Hello there\nBye");
  });
});

describe("assemble / raport", () => {
  it("składa z oryginalnych numerów i timecodów; 'pending' zostaje oryginałem", async () => {
    const src = mk(3);
    const res = await translateEpisode(src, { translate: echo, targetLanguage: "Polish", context: {}, budget: { maxEntries: 2 }, contextBefore: 5, contextAfter: 3, repair: noWait });
    res.entries[2] = { text: "", status: "pending" };
    const out = assembleEntries(src, res);
    expect(out.map((e) => [e.index, e.start, e.end])).toEqual(src.map((e) => [e.index, e.start, e.end]));
    expect(out.map((e) => e.lines)).toEqual([["PL L0"], ["PL L1"], ["L2"]]);
  });

  it("raport zawiera ostrzeżenia tylko dla przetłumaczonych wpisów", () => {
    const src: SrtEntry[] = [{ index: 1, start: "00:00:01,000", end: "00:00:05,000", lines: ["Hi"] }];
    const rep = reportEpisode(src, {
      entries: [{ text: "x".repeat(50), status: "ok" }], failedBatches: [], cancelled: false,
      stats: { calls: 1, validationRetries: 0, splits: 0, backoffWaits: 0, usage: {}, notices: [] },
    });
    expect(rep[0]!.warnings.map((w) => w.code)).toEqual(["line-too-long"]);
  });
});

describe("adapter HTTP", () => {
  const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, ...init });
  const req = { targetLanguage: "Polish", entries: [{ id: 0, text: "Hi" }], before: [], after: [], context: {} };

  it("zwraca wynik 200 i wysyła hasło", async () => {
    const f = vi.fn(async () => json({ entries: [{ id: 0, text: "Cześć" }], usage: {}, model: "m" }));
    const r = await createHttpTranslate({ fetchImpl: f as never, password: "pw" })(req);
    expect(r.entries[0]!.text).toBe("Cześć");
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)["x-access-password"]).toBe("pw");
  });

  it("429 z Retry-After -> ProviderError(rate-limit) z opóźnieniem", async () => {
    const f = async () => json({ error: "limit" }, { status: 429, headers: { "retry-after": "7" } });
    await expect(createHttpTranslate({ fetchImpl: f as never })(req)).rejects.toMatchObject({ kind: "rate-limit", retryAfterMs: 7000 });
  });

  it("kind z treści odpowiedzi ma pierwszeństwo, błąd sieci -> timeout (retryowalny)", async () => {
    const f1 = async () => json({ error: "x", kind: "overloaded" }, { status: 502 });
    await expect(createHttpTranslate({ fetchImpl: f1 as never })(req)).rejects.toMatchObject({ kind: "overloaded" });
    const f2 = async () => { throw new TypeError("network"); };
    await expect(createHttpExtract({ fetchImpl: f2 as never })({ targetLanguage: "Polish", context: {}, episodes: [] })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("przerwanie (abort) nie jest maskowane", async () => {
    const ac = new AbortController();
    ac.abort();
    const f = async () => { throw new DOMException("aborted", "AbortError"); };
    await expect(createHttpTranslate({ fetchImpl: f as never, signal: ac.signal })(req)).rejects.toMatchObject({ name: "AbortError" });
  });
});
