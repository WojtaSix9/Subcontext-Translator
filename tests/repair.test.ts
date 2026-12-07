import { describe, expect, it, vi } from "vitest";
import { ProviderError, parseRetryDelayMs } from "../lib/llm/errors";
import type { TranslateFn } from "../lib/pipeline/repair";
import { translateWithRepair } from "../lib/pipeline/repair";
import { withBackoff } from "../lib/pipeline/backoff";

const entries = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i, text: `Line ${i}` }));
const params = (n: number) => ({ targetLanguage: "Polish", entries: entries(n), before: [], after: [], context: {} });
const ok = (req: Parameters<TranslateFn>[0]) => ({
  entries: req.entries.map((e) => ({ id: e.id, text: `PL ${e.text}` })),
  usage: { inputTokens: 10, outputTokens: 5 },
  model: "m",
});
const noSleep = { sleep: async () => {}, random: () => 0.5 };

describe("translateWithRepair", () => {
  it("poprawna paczka: jedno wywołanie, zsumowane tokeny", async () => {
    const fn = vi.fn<TranslateFn>(async (r) => ok(r));
    const { entries: out, stats } = await translateWithRepair(fn, params(3), { backoff: noSleep });
    expect(out.map((e) => e.text)).toEqual(["PL Line 0", "PL Line 1", "PL Line 2"]);
    expect(stats).toMatchObject({ calls: 1, validationRetries: 0, splits: 0 });
    expect(stats.usage.inputTokens).toBe(10);
  });

  it("twardy błąd -> ponowienie z informacją o błędzie", async () => {
    const hints: (string | undefined)[] = [];
    let n = 0;
    const fn: TranslateFn = async (r) => {
      hints.push(r.retryHint);
      if (n++ === 0) return { ...ok(r), entries: ok(r).entries.slice(1) };
      return ok(r);
    };
    const { entries: out, stats } = await translateWithRepair(fn, params(3), { backoff: noSleep });
    expect(out.every((e) => e.status === "ok")).toBe(true);
    expect(stats.validationRetries).toBe(1);
    expect(hints[0]).toBeUndefined();
    expect(hints[1]).toMatch(/Missing ids in output: 0/);
  });

  it("po 3 nieudanych próbach dzieli paczkę na pół", async () => {
    const sizes: number[] = [];
    const fn: TranslateFn = async (r) => {
      sizes.push(r.entries.length);
      if (r.entries.length > 2) return { ...ok(r), entries: [] }; // duże paczki zawsze złe
      return ok(r);
    };
    const { entries: out, stats } = await translateWithRepair(fn, params(4), { backoff: noSleep });
    expect(sizes).toEqual([4, 4, 4, 2, 2]);
    expect(stats.splits).toBe(1);
    expect(out.map((e) => e.status)).toEqual(["ok", "ok", "ok", "ok"]);
    expect(out.map((e) => e.id)).toEqual([0, 1, 2, 3]);
  });

  it("wpis, którego nie da się przetłumaczyć, wraca jako oryginał z flagą", async () => {
    const fn: TranslateFn = async (r) => ({
      ...ok(r),
      entries: ok(r).entries.map((e) => (e.id === 1 ? { ...e, text: "" } : e)),
    });
    const { entries: out } = await translateWithRepair(fn, params(3), { backoff: noSleep });
    expect(out.map((e) => e.status)).toEqual(["ok", "untranslated", "ok"]);
    expect(out[1]).toMatchObject({ text: "Line 1" });
    expect(out[1]!.reason).toMatch(/empty/);
  });

  it("kontekst po podziale: prawa połowa widzi tłumaczenie lewej, lewa widzi źródło prawej", async () => {
    const seen: { ids: number[]; before: unknown; after: unknown }[] = [];
    const fn: TranslateFn = async (r) => {
      seen.push({ ids: r.entries.map((e) => e.id), before: r.before, after: r.after });
      if (r.entries.length > 2) return { ...ok(r), entries: [] };
      return ok(r);
    };
    await translateWithRepair(fn, params(4), { backoff: noSleep });
    const left = seen.find((s) => s.ids.join() === "0,1")!;
    const right = seen.find((s) => s.ids.join() === "2,3")!;
    expect(left.after).toEqual([{ id: 2, source: "Line 2" }, { id: 3, source: "Line 3" }]);
    expect(right.before).toEqual([
      { id: 0, source: "Line 0", translation: "PL Line 0" },
      { id: 1, source: "Line 1", translation: "PL Line 1" },
    ]);
  });

  it("nieprawidłowy JSON modelu traktowany jak błąd paczki", async () => {
    let n = 0;
    const fn: TranslateFn = async (r) => {
      if (n++ === 0) throw new ProviderError("bad-response", "zły JSON");
      return ok(r);
    };
    const { stats } = await translateWithRepair(fn, params(2), { backoff: noSleep });
    expect(stats.validationRetries).toBe(1);
  });

  it("429 jest ponawiane backoffem, nie liczy się jako błąd walidacji", async () => {
    let n = 0;
    const fn: TranslateFn = async (r) => {
      if (n++ < 2) throw new ProviderError("rate-limit", "429", 5000);
      return ok(r);
    };
    const waits: number[] = [];
    const { stats } = await translateWithRepair(fn, params(2), {
      backoff: { sleep: async (ms) => void waits.push(ms), random: () => 0 },
    });
    expect(stats).toMatchObject({ calls: 3, backoffWaits: 2, validationRetries: 0 });
    expect(waits.every((w) => w >= 5000)).toBe(true);
  });

  it("błąd nieretryowalny leci od razu", async () => {
    const fn: TranslateFn = async () => {
      throw new ProviderError("model-not-found", "404");
    };
    await expect(translateWithRepair(fn, params(2), { backoff: noSleep })).rejects.toThrow("404");
  });
});

describe("withBackoff", () => {
  const classify = () => ({ retryable: true });
  it("rośnie wykładniczo z jitterem i kończy po maxAttempts", async () => {
    const waits: number[] = [];
    let calls = 0;
    await expect(
      withBackoff(async () => { calls++; throw new Error("x"); }, classify, {
        maxAttempts: 4, baseDelayMs: 1000, maxDelayMs: 10_000, random: () => 1,
        sleep: async (ms) => void waits.push(ms),
      }),
    ).rejects.toThrow("x");
    expect(calls).toBe(4);
    expect(waits).toEqual([1000, 2000, 4000]);
  });
  it("respektuje Retry-After i maxDelay", async () => {
    const waits: number[] = [];
    let n = 0;
    await withBackoff(
      async () => { if (n++ === 0) throw new Error("x"); return 1; },
      () => ({ retryable: true, retryAfterMs: 7000 }),
      { baseDelayMs: 100, maxDelayMs: 10_000, random: () => 0, sleep: async (ms) => void waits.push(ms) },
    );
    expect(waits).toEqual([7000]);
  });
});

describe("parseRetryDelayMs", () => {
  it("czyta RetryInfo i tekst 'retry in'", () => {
    expect(parseRetryDelayMs('{"retryDelay": "34s"}')).toBe(34000);
    expect(parseRetryDelayMs("Please retry in 2.5s.")).toBe(2500);
    expect(parseRetryDelayMs("nope")).toBeUndefined();
  });
});
