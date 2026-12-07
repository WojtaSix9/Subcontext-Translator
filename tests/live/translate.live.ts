import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProvider } from "../../lib/llm";
import { makeBatches, toModelEntries } from "../../lib/pipeline/batch";
import { translateWithRepair } from "../../lib/pipeline/repair";
import { decodeSrtBytes, parseSrt, serializeSrt } from "../../lib/srt";
import { entryWarnings } from "../../lib/validate";

const file = process.env.SUBCONTEXT_LIVE_SRT;
const limit = Number(process.env.SUBCONTEXT_LIVE_ENTRIES ?? 80);
const batchSize = Number(process.env.SUBCONTEXT_LIVE_BATCH ?? 40);
const out = process.env.SUBCONTEXT_LIVE_OUT;

describe.skipIf(!file)("paczki end-to-end z walidacją i naprawą (prawdziwy model)", () => {
  it("zachowuje numery i timecody, zwraca statystyki", async () => {
    const { entries } = parseSrt(decodeSrtBytes(readFileSync(file!)).text);
    const subset = entries.slice(0, limit);
    const provider = createProvider(process.env.GEMINI_API_KEY ?? "");
    const translatedText = new Map<number, string>();
    const untranslated: number[] = [];
    let calls = 0, retries = 0, splits = 0, waits = 0;
    const notices = new Set<string>();
    const t0 = Date.now();

    for (const slice of makeBatches(subset.length, batchSize)) {
      const before = Array.from({ length: Math.min(5, slice.from) }, (_, k) => {
        const i = slice.from - Math.min(5, slice.from) + k;
        return { id: i, source: subset[i]!.lines.join("\n"), translation: translatedText.get(i) };
      });
      const after = subset.slice(slice.to, slice.to + 3).map((e, k) => ({ id: slice.to + k, source: e.lines.join("\n") }));
      const r = await translateWithRepair((req) => provider.translateBatch({ ...req, targetLanguage: "Polish" }), {
        targetLanguage: "Polish",
        entries: toModelEntries(subset, slice),
        before,
        after,
        context: { title: "Pennyworth", tone: "brytyjski czarny humor, sci-fi noir", defaultAddressForm: "ty" },
      });
      for (const e of r.entries) {
        translatedText.set(e.id, e.text);
        if (e.status === "untranslated") untranslated.push(e.id);
      }
      calls += r.stats.calls; retries += r.stats.validationRetries; splits += r.stats.splits; waits += r.stats.backoffWaits;
      r.stats.notices.forEach((n) => notices.add(n));
    }

    expect(translatedText.size).toBe(subset.length);
    const translated = subset.map((e, i) => ({ ...e, lines: translatedText.get(i)!.split("\n") }));
    translated.forEach((t, i) => {
      expect([t.index, t.start, t.end]).toEqual([subset[i]!.index, subset[i]!.start, subset[i]!.end]);
    });
    expect(parseSrt(serializeSrt(translated)).entries.map((e) => [e.index, e.start, e.end])).toEqual(
      subset.map((e) => [e.index, e.start, e.end]),
    );

    const warn = translated.flatMap((t, i) =>
      entryWarnings({ sourceText: subset[i]!.lines.join("\n"), translatedLines: t.lines, start: t.start, end: t.end }).map((w) => w.code),
    );
    const byCode = warn.reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {});
    if (out) writeFileSync(out, serializeSrt(translated));
    console.log(
      `entries=${subset.length} calls=${calls} validationRetries=${retries} splits=${splits} backoffWaits=${waits} ` +
        `untranslated=${untranslated.length} warnings=${JSON.stringify(byCode)} time=${((Date.now() - t0) / 1000).toFixed(1)}s notices=${[...notices].join("|") || "-"}`,
    );
  });
});
