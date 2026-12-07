import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProvider } from "../../lib/llm";
import { assembleEntries, reportEpisode } from "../../lib/pipeline/assemble";
import { translateEpisode } from "../../lib/pipeline/episode";
import { decodeSrtBytes, parseSrt, serializeSrt } from "../../lib/srt";

const file = process.env.SUBCONTEXT_LIVE_SRT;
const out = process.env.SUBCONTEXT_LIVE_OUT;
const limit = Number(process.env.SUBCONTEXT_LIVE_ENTRIES ?? 100000);

describe.skipIf(!file)("jeden odcinek, duże paczki, bez przebiegu 0", () => {
  it("tłumaczy i raportuje metryki", async () => {
    const entries = parseSrt(decodeSrtBytes(readFileSync(file!)).text).entries.slice(0, limit);
    const provider = createProvider(process.env.GEMINI_API_KEY ?? "");
    const t0 = Date.now();
    const calls: string[] = [];
    const res = await translateEpisode(entries, {
      translate: async (r) => {
        const t = Date.now();
        try {
          const x = await provider.translateBatch(r);
          calls.push(`${r.entries.length}e ${((Date.now() - t) / 1000).toFixed(0)}s`);
          return x;
        } catch (e) {
          calls.push(`${r.entries.length}e ERR ${(e as { kind?: string }).kind} ${((Date.now() - t) / 1000).toFixed(0)}s ${String((e as Error).message).slice(0, 260)}`);
          throw e;
        }
      },
      targetLanguage: "Polish",
      context: { title: "Pennyworth", tone: "brytyjski czarny humor, sci-fi noir, lata 60.", defaultAddressForm: "ty" },
      contextBefore: 5,
      contextAfter: 3,
    });
    const assembled = assembleEntries(entries, res);
    assembled.forEach((a, i) => expect([a.index, a.start, a.end]).toEqual([entries[i]!.index, entries[i]!.start, entries[i]!.end]));
    const warn: Record<string, number> = {};
    for (const r of reportEpisode(entries, res)) for (const w of r.warnings) warn[w.code] = (warn[w.code] ?? 0) + 1;
    if (out) writeFileSync(out, serializeSrt(assembled));
    const count = (s: string) => res.entries.filter((e) => e.status === s).length;
    console.log(
      JSON.stringify({
        model: process.env.GEMINI_MODEL, entries: entries.length, secs: Math.round((Date.now() - t0) / 1000), calls,
        stats: { calls: res.stats.calls, validationRetries: res.stats.validationRetries, splits: res.stats.splits, backoffWaits: res.stats.backoffWaits },
        ok: count("ok"), untranslated: count("untranslated"), failed: count("failed"), failedBatches: res.failedBatches, fatal: res.fatal,
        tokens: res.stats.usage, warnings: warn, notices: res.stats.notices,
      }),
    );
  });
});
