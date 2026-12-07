import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProvider } from "../../lib/llm";
import { makeBatches, toModelEntries } from "../../lib/pipeline/batch";
import { decodeSrtBytes, parseSrt, serializeSrt } from "../../lib/srt";

const file = process.env.SUBCONTEXT_LIVE_SRT;
const limit = Number(process.env.SUBCONTEXT_LIVE_ENTRIES ?? 40);
const out = process.env.SUBCONTEXT_LIVE_OUT;

describe.skipIf(!file)("jedna paczka end-to-end (prawdziwy model)", () => {
  it("zachowuje numery i timecody, tłumaczy tekst", async () => {
    const { entries } = parseSrt(decodeSrtBytes(readFileSync(file!)).text);
    const subset = entries.slice(0, limit);
    const slice = makeBatches(subset.length, limit)[0]!;
    const res = await createProvider().translateBatch({
      targetLanguage: "Polish",
      entries: toModelEntries(subset, slice),
      before: [],
      after: [],
      context: { title: "Pennyworth", tone: "brytyjski czarny humor, sci-fi noir", defaultAddressForm: "ty" },
    });

    const sent = toModelEntries(subset, slice);
    expect(res.entries.map((e) => e.id)).toEqual(sent.map((e) => e.id));
    expect(res.entries.every((e) => e.text.trim() !== "")).toBe(true);

    const byId = new Map(res.entries.map((e) => [e.id, e.text]));
    const translated = subset.map((e, i) => ({ ...e, lines: (byId.get(i) as string).split("\n") }));

    // Timecody i numery: identyczne z oryginałem.
    translated.forEach((t, i) => {
      expect([t.index, t.start, t.end]).toEqual([subset[i]!.index, subset[i]!.start, subset[i]!.end]);
    });
    const reparsed = parseSrt(serializeSrt(translated));
    expect(reparsed.entries.map((e) => [e.index, e.start, e.end])).toEqual(
      subset.map((e) => [e.index, e.start, e.end]),
    );
    if (out) writeFileSync(out, serializeSrt(translated));
    console.log(`model=${res.model} usage=${JSON.stringify(res.usage)} notice=${res.notice ?? "-"}`);
  });
});
