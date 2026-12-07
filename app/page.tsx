"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { Stepper, type Step } from "@/components/Stepper";
import { ProgressStep, type Live } from "@/components/ProgressStep";
import { ResultStep } from "@/components/ResultStep";
import { CompareView } from "@/components/CompareView";
import { ModelInfo, type ModelInfoData } from "@/components/ModelInfo";
import { ResumeBanner } from "@/components/ResumeBanner";
import { UploadStep, type ContextForm } from "@/components/UploadStep";
import { loadEpisodes, moveItem, sortEpisodes, type LoadedEpisode } from "@/lib/app/files";
import { buildUserGlossary, incompleteEpisodeIds, userContextWithOptions } from "@/lib/app/session";
import { clearSession, fromSaved, loadSession, saveSession, summarizeSaved, toSaved } from "@/lib/app/persist";
import type { Glossary } from "@/lib/llm/schemas";
import type { Usage } from "@/lib/llm/provider";
import { readDailyUsage, withUsage, type DailyUsage } from "@/lib/app/usage";
import { parseUserGlossary } from "@/lib/pipeline/userGlossary";
import { createHttpTranslate } from "@/lib/pipeline/client";
import type { EpisodeResult } from "@/lib/pipeline/episode";
import { estimateCalls } from "@/lib/pipeline/estimate";
import { freezeGlossary } from "@/lib/pipeline/glossary";
import { translateSeason, type UserContext } from "@/lib/pipeline/season";

export default function Home() {
  const [step, setStep] = useState<Step>("upload");
  const [episodes, setEpisodes] = useState<LoadedEpisode[]>([]);
  const [context, setContext] = useState<ContextForm>({ title: "", tone: "", addressForm: "", notes: "", keepProperNames: true });
  const [apiKey, setApiKey] = useState("");
  const [manualText, setManualText] = useState("");
  const [concurrency, setConcurrency] = useState(3);
  const [autoWrap, setAutoWrap] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [glossary, setGlossary] = useState<Glossary | null>(null);
  const [results, setResults] = useState<Map<string, EpisodeResult>>(new Map());
  const [live, setLive] = useState<Record<string, Live>>({});
  const [running, setRunning] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const resultsRef = useRef(results);
  const [view, setView] = useState<"translate" | "compare">("translate");
  const [modelInfo, setModelInfo] = useState<ModelInfoData | null>(null);
  const [usedModels, setUsedModels] = useState<Record<string, number>>({});
  const [today, setToday] = useState<DailyUsage>({ day: "", calls: {} });
  const [saved, setSaved] = useState<ReturnType<typeof fromSaved>>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ episodes, context, manualText, concurrency, autoWrap, glossary: null as Glossary | null });

  latest.current = { episodes, context, manualText, concurrency, autoWrap, glossary };

  /** Zapis postępu w przeglądarce (IndexedDB), z opóźnieniem, żeby nie zapisywać po każdym znaku. */
  function scheduleSave() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const l = latest.current;
      if (l.episodes.length === 0) return;
      void saveSession(toSaved({ ...l, results: resultsRef.current }));
    }, 700);
  }

  useEffect(() => {
    void loadSession().then(setSaved);
    setToday(readDailyUsage());
    fetch("/api/model")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => setModelInfo(m))
      .catch(() => setModelInfo(null));
  }, []);

  useEffect(() => {
    scheduleSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodes, context, manualText, concurrency, autoWrap, glossary, results]);

  function resume() {
    if (!saved) return;
    setEpisodes(saved.episodes);
    setContext(saved.context);
    setManualText(saved.manualText);
    setConcurrency(saved.concurrency);
    setAutoWrap(saved.autoWrap);
    setGlossary(saved.glossary);
    resultsRef.current = saved.results;
    setResults(saved.results);
    setStep(saved.results.size > 0 && saved.glossary ? "progress" : "upload");
    setSaved(null);
  }

  function discard() {
    void clearSession();
    setSaved(null);
  }

  const usable = useMemo(() => episodes.filter((e) => !e.error), [episodes]);
  const estimate = useMemo(() => estimateCalls(usable.map((e) => e.entries)), [usable]);
  const ignored = useMemo(() => parseUserGlossary(manualText).ignored, [manualText]);

  const user = (): UserContext =>
    userContextWithOptions(
      {
        title: context.title || undefined,
        tone: context.tone || undefined,
        defaultAddressForm: context.addressForm || undefined,
        notes: context.notes || undefined,
      },
      context.keepProperNames,
    );

  async function addFiles(files: File[]) {
    const srt = files.filter((f) => /\.srt$/i.test(f.name));
    const loaded = await Promise.all(srt.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    setEpisodes((cur) => loadEpisodes(loaded, cur));
    if (srt.length < files.length) setError("Pominięto pliki inne niż .srt.");
    else setError(null);
  }

  /** Glosariusz to tylko własne pozycje użytkownika (bez wywołania modelu), więc tłumaczenie rusza od razu. */
  async function start() {
    setError(null);
    const g = buildUserGlossary(usable, manualText).glossary;
    setGlossary(g);
    resultsRef.current = new Map();
    setResults(new Map());
    await run(undefined, g);
  }

  async function run(only?: Set<string>, g: Glossary | null = glossary) {
    if (!g) return;
    const ac = new AbortController();
    abort.current = ac;
    setRunning(true);
    setFatal(null);
    setStep("progress");
    try {
      const out = await translateSeason(usable.map((e) => ({ id: e.id, entries: e.entries })), {
        translate: withUsage(createHttpTranslate({ apiKey, signal: ac.signal }), (model, t) => {
          setUsedModels((u) => ({ ...u, [model]: (u[model] ?? 0) + 1 }));
          setToday(t);
        }),
        targetLanguage: "Polish",
        user: user(),
        glossary: freezeGlossary(g),
        concurrency,
        signal: ac.signal,
        previous: resultsRef.current,
        only,
        onProgress: (id, p) => setLive((l) => ({ ...l, [id]: { done: p.doneEntries, total: p.totalEntries } })),
        onCheckpoint: (id, r) => {
          resultsRef.current = new Map(resultsRef.current).set(id, r);
          scheduleSave();
        },
      });
      const merged = new Map(resultsRef.current);
      for (const [id, r] of out) merged.set(id, r);
      resultsRef.current = merged;
      setResults(merged);
      const f = [...merged.values()].find((r) => r.fatal)?.fatal;
      setFatal(f ? f.message : null);
    } catch (e) {
      setFatal(e instanceof Error ? e.message : "Nieoczekiwany błąd.");
    } finally {
      setRunning(false);
      setLive({});
    }
  }

  const totals = useMemo(() => {
    const u: Usage = { inputTokens: 0, outputTokens: 0 };
    let calls = 0;
    for (const r of results.values()) {
      calls += r.stats.calls;
      u.inputTokens = (u.inputTokens ?? 0) + (r.stats.usage.inputTokens ?? 0);
      u.outputTokens = (u.outputTokens ?? 0) + (r.stats.usage.outputTokens ?? 0);
    }
    return { usage: u, calls };
  }, [results]);

  const reached = results.size > 0;
  const canGo = (s: Step) => s === "upload" || ((s === "progress" || s === "result") && reached) || (s === "progress" && running);

  return (
    <>
      <Header />
      <Hero />
      <main id="app" className="scroll-mt-4 border-t border-line bg-mist">
        <div className="mx-auto max-w-4xl space-y-5 px-6 py-10">
          <div role="tablist" aria-label="Widok" className="flex gap-2">
            {([["translate", "Tłumaczenie"], ["compare", "Porównanie"]] as const).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${view === id ? "bg-ink text-white" : "border border-line bg-paper text-ink hover:bg-brand-soft"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {view === "compare" && <CompareView />}
          <div className={view === "translate" ? "space-y-5" : "hidden"}>
          <ModelInfo info={modelInfo} used={usedModels} today={today} />
          <Stepper step={step} canGo={canGo} locked={running} onGo={setStep} />
          {saved && episodes.length === 0 && step === "upload" && <ResumeBanner summary={summarizeSaved(saved)} onResume={resume} onDiscard={discard} />}

      {step === "upload" && (
        <UploadStep
          episodes={episodes}
          onAddFiles={addFiles}
          onMove={(f, t) => setEpisodes((e) => moveItem(e, f, t))}
          onRemove={(i) => setEpisodes((e) => e.filter((_, j) => j !== i))}
          onAutoSort={() => setEpisodes((e) => sortEpisodes(e))}
          context={context}
          onContext={setContext}
          apiKey={apiKey}
          onApiKey={setApiKey}
          manualText={manualText}
          onManualText={setManualText}
          autoWrap={autoWrap}
          onAutoWrap={setAutoWrap}
          concurrency={concurrency}
          onConcurrency={setConcurrency}
          estimate={estimate}
          ignored={ignored}
          error={error}
          onStartNow={start}
        />
      )}
      {step === "progress" && (
        <ProgressStep
          episodes={episodes}
          results={results}
          live={live}
          running={running}
          fatal={fatal}
          apiKey={apiKey}
          onApiKey={setApiKey}
          onCancel={() => abort.current?.abort()}
          onRetryAll={() => void run(incompleteEpisodeIds(usable, resultsRef.current))}
          onRetryEpisode={(id) => void run(new Set([id]))}
          onShowResult={() => setStep("result")}
        />
      )}
      {step === "result" && glossary && (
        <ResultStep episodes={usable} results={results} glossary={glossary} usage={totals.usage} calls={totals.calls} autoWrap={autoWrap} onAutoWrap={setAutoWrap} onBack={() => setStep("progress")} />
      )}
          </div>
        </div>
      </main>
    </>
  );
}
