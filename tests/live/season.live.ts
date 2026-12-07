import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createProvider } from "../../lib/llm";
import { assembleEntries, reportEpisode } from "../../lib/pipeline/assemble";
import { buildGlossary, episodeText, freezeGlossary } from "../../lib/pipeline/glossary";
import { translateSeason } from "../../lib/pipeline/season";
import { orderEpisodes } from "../../lib/episodes";
import { decodeSrtBytes, parseSrt, serializeSrt } from "../../lib/srt";

const dir = process.env.SUBCONTEXT_LIVE_DIR;
const outDir = process.env.SUBCONTEXT_LIVE_OUT_DIR;
const concurrency = Number(process.env.SUBCONTEXT_LIVE_CONCURRENCY ?? 3);
const maxBatchEntries = Number(process.env.SUBCONTEXT_LIVE_BATCH ?? 200);
const maxBatchChars = Number(process.env.SUBCONTEXT_LIVE_BATCH_CHARS ?? 16000);
const maxEntries = Number(process.env.SUBCONTEXT_LIVE_ENTRIES ?? 100000);

describe.skipIf(!dir)("sezon end-to-end: przebieg 0 + zamrożony glosariusz + równoległe odcinki", () => {
  it("działa na prawdziwych plikach", async () => {
    const names = orderEpisodes(readdirSync(dir!).filter((f) => f.endsWith(".srt"))).map((d) => d.name);
    const eps = names.map((name) => ({
      id: name.replace(/\.srt$/i, ""),
      entries: parseSrt(decodeSrtBytes(readFileSync(path.join(dir!, name))).text).entries.slice(0, maxEntries),
    }));
    const provider = createProvider(process.env.GEMINI_API_KEY ?? "");
    const user = { title: "Pennyworth", tone: "brytyjski czarny humor, sci-fi noir, lata 60.", defaultAddressForm: "ty" };

    // Przebieg 0
    const t0 = Date.now();
    const g = await buildGlossary((i) => provider.extractGlossary(i), {
      targetLanguage: "Polish",
      context: user,
      episodes: eps.map((e) => ({ episode: e.id, text: episodeText(e.entries) })),
    });
    const tGlossary = (Date.now() - t0) / 1000;
    if (outDir) {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(path.join(outDir, "glossary.json"), JSON.stringify(g.glossary, null, 2));
    }
    expect(g.glossary.episode_summaries.length).toBe(eps.length);
    const glossary = freezeGlossary(g.glossary);

    // Przebieg 1
    const t1 = Date.now();
    const progress = new Map<string, number>();
    const results = await translateSeason(eps, {
      translate: async (r) => {
        const t = Date.now();
        const tag = `ids ${r.entries[0]!.id}-${r.entries.at(-1)!.id}${r.retryHint ? " retry" : ""}`;
        try {
          const res = await provider.translateBatch(r);
          if (process.env.SUBCONTEXT_LIVE_TRACE) console.log(`[call] ${tag} ok ${((Date.now() - t) / 1000).toFixed(1)}s model=${res.model}`);
          return res;
        } catch (e) {
          const x = e as { kind?: string; status?: number; retryAfterMs?: number };
          console.log(`[call] ${tag} ERR ${x.kind} status=${x.status} retryAfter=${x.retryAfterMs} ${((Date.now() - t) / 1000).toFixed(1)}s`);
          throw e;
        }
      },
      targetLanguage: "Polish",
      user,
      glossary,
      concurrency,
      budget: { maxEntries: maxBatchEntries, maxChars: maxBatchChars },
      onProgress: (id, p) => progress.set(id, p.doneEntries),
    });
    const tTranslate = (Date.now() - t1) / 1000;

    let calls = 0, retries = 0, splits = 0, waits = 0, untranslated = 0, failed = 0, total = 0, inTok = 0, outTok = 0, thTok = 0;
    const warn: Record<string, number> = {};
    const notices = new Set<string>();
    for (const e of eps) {
      const r = results.get(e.id)!;
      calls += r.stats.calls; retries += r.stats.validationRetries; splits += r.stats.splits; waits += r.stats.backoffWaits;
      inTok += r.stats.usage.inputTokens ?? 0; outTok += r.stats.usage.outputTokens ?? 0; thTok += r.stats.usage.thoughtTokens ?? 0;
      r.stats.notices.forEach((n) => notices.add(n));
      untranslated += r.entries.filter((x) => x.status === "untranslated").length;
      failed += r.entries.filter((x) => x.status === "failed").length;
      total += e.entries.length;

      const out = assembleEntries(e.entries, r);
      expect(out.map((x) => [x.index, x.start, x.end])).toEqual(e.entries.map((x) => [x.index, x.start, x.end]));
      for (const rep of reportEpisode(e.entries, r, glossary.terms)) for (const w of rep.warnings) warn[w.code] = (warn[w.code] ?? 0) + 1;
      if (outDir) writeFileSync(path.join(outDir, `${e.id}.pl.srt`), serializeSrt(out));
    }
    console.log(
      JSON.stringify({
        episodes: eps.length, entries: total, maxBatchEntries, maxBatchChars, concurrency,
        glossary: { mode: g.mode, calls: g.calls, secs: tGlossary, terms: g.glossary.terms.length, characters: g.glossary.characters.length, tokens: g.usage },
        translate: { secs: tTranslate, calls, validationRetries: retries, splits, backoffWaits: waits, untranslated, failed, tokens: { inTok, outTok, thTok } },
        warnings: warn, notices: [...notices],
      }),
    );
    expect(failed).toBe(0);
  });
});
