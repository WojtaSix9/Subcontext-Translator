/**
 * npm run eval: przepuszcza fixture przez PRAWDZIWY model i raportuje regresje strukturalne.
 * Ocena jakości tłumaczenia pozostaje po stronie człowieka (wynik zapisujemy do pliku).
 *
 * Klucz: GEMINI_API_KEY z .env.local (tylko to narzędzie; aplikacja pobiera klucz od użytkownika).
 * Model: GEMINI_MODEL / GEMINI_MODEL_FALLBACK z .env.local.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createProvider } from "../lib/llm";
import { assembleEntries, reportEpisode } from "../lib/pipeline/assemble";
import { EPISODE_DEFAULTS, translateEpisode } from "../lib/pipeline/episode";
import { parseSrt, serializeSrt, tagsMatch } from "../lib/srt";
import { LIMITS } from "../lib/validate/warnings";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const SRT = "tests/fixtures/eval.srt";
const META = JSON.parse(readFileSync("tests/fixtures/eval.json", "utf8"));
const OUT = process.env.EVAL_OUT ?? "eval-output.srt"; // zignorowany przez git

function histogram(values: number[], edges: number[]): string {
  const buckets = edges.map(() => 0);
  let over = 0;
  for (const v of values) {
    const i = edges.findIndex((e) => v <= e);
    if (i === -1) over++;
    else buckets[i]!++;
  }
  return edges.map((e, i) => `≤${e}:${buckets[i]}`).join(" ") + ` >${edges[edges.length - 1]}:${over}`;
}

async function main() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Brak GEMINI_API_KEY w .env.local.");
  const entries = parseSrt(readFileSync(SRT, "utf8")).entries;
  const provider = createProvider(key);
  const t0 = Date.now();
  const res = await translateEpisode(entries, {
    translate: (r) => provider.translateBatch(r),
    targetLanguage: "Polish",
    context: { ...META.context, characters: META.characters, terms: META.terms },
    ...EPISODE_DEFAULTS,
  });
  const secs = (Date.now() - t0) / 1000;
  const assembled = assembleEntries(entries, res);
  const failures: string[] = [];

  // 1. Zgodność liczby, numerów i timecodów.
  if (assembled.length !== entries.length) failures.push(`liczba wpisów: ${assembled.length} ≠ ${entries.length}`);
  entries.forEach((e, i) => {
    const a = assembled[i];
    if (!a || a.index !== e.index || a.start !== e.start || a.end !== e.end) failures.push(`wpis ${e.index}: numer/timecode zmieniony`);
  });

  // 2. Tagi zachowane (tylko tam, gdzie tłumaczenie się udało).
  let tagBad = 0;
  entries.forEach((e, i) => {
    if (res.entries[i]?.status === "ok" && !tagsMatch(e.lines.join("\n"), assembled[i]!.lines.join("\n"))) tagBad++;
  });
  if (tagBad) failures.push(`tagi niezgodne w ${tagBad} wpisach`);

  // 3. Statusy.
  const count = (s: string) => res.entries.filter((e) => e.status === s).length;
  if (count("ok") !== entries.length) failures.push(`nie wszystko przetłumaczone: ok=${count("ok")}/${entries.length}`);
  if (res.fatal) failures.push(`błąd krytyczny (${res.fatal.kind}): ${res.fatal.message}`);

  // 4. Linie i ostrzeżenia (informacyjnie).
  const lineLens = assembled.flatMap((a) => a.lines.map((l) => l.length));
  const reports = reportEpisode(entries, res, META.terms.map((t: { source: string; target: string }) => ({ source: t.source, target: t.target })));
  const warn: Record<string, number> = {};
  for (const r of reports) for (const w of r.warnings) warn[w.code] = (warn[w.code] ?? 0) + 1;

  // 5. Użycie terminów glosariusza.
  const termUse = META.terms.map((t: { source: string; target: string }) => {
    const stem = t.target.toLowerCase().slice(0, Math.max(4, t.target.length - 2));
    const inSource = entries.filter((e) => e.lines.join(" ").toLowerCase().includes(t.source.toLowerCase())).length;
    const used = assembled.filter((a, i) => entries[i]!.lines.join(" ").toLowerCase().includes(t.source.toLowerCase()) && a.lines.join(" ").toLowerCase().includes(stem)).length;
    return `${t.source} → ${t.target}: ${used}/${inSource}`;
  });

  writeFileSync(OUT, serializeSrt(assembled));

  console.log(`\nModel: ${process.env.GEMINI_MODEL}${process.env.GEMINI_MODEL_FALLBACK ? ` (zapas: ${process.env.GEMINI_MODEL_FALLBACK})` : ""}`);
  console.log(`Wpisy: ${entries.length}, ok=${count("ok")}, untranslated=${count("untranslated")}, failed=${count("failed")}`);
  console.log(`Czas: ${secs.toFixed(1)} s, zapytań: ${res.stats.calls}, ponowień walidacji: ${res.stats.validationRetries}, podziałów: ${res.stats.splits}, czekań backoff: ${res.stats.backoffWaits}`);
  console.log(`Tokeny: ${JSON.stringify(res.stats.usage)}`);
  console.log(`Długość linii (limit ${LIMITS.maxLineChars}): ${histogram(lineLens, [20, 30, LIMITS.maxLineChars])}`);
  console.log(`Ostrzeżenia: ${JSON.stringify(warn)}`);
  console.log(`Terminy glosariusza:\n  ${termUse.join("\n  ")}`);
  console.log(`Wynik zapisano w ${OUT} (do oceny jakości przez człowieka).`);

  if (failures.length) {
    console.error(`\nREGRESJE STRUKTURALNE:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nStruktura OK.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
