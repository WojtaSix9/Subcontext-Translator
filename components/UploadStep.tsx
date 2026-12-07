"use client";
import { useRef, useState } from "react";
import type { LoadedEpisode } from "@/lib/app/files";
import type { GlossaryMode } from "@/lib/app/session";
import type { CallEstimate } from "@/lib/pipeline/estimate";
import { Button, Field, Notice, Section, inputClass } from "./ui";

export interface ContextForm {
  title: string;
  tone: string;
  addressForm: string;
  notes: string;
  keepProperNames: boolean;
}

interface Props {
  episodes: LoadedEpisode[];
  onAddFiles: (files: File[]) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onAutoSort: () => void;
  context: ContextForm;
  onContext: (c: ContextForm) => void;
  apiKey: string;
  onApiKey: (k: string) => void;
  mode: GlossaryMode;
  onMode: (m: GlossaryMode) => void;
  manualText: string;
  onManualText: (t: string) => void;
  autoWrap: boolean;
  onAutoWrap: (v: boolean) => void;
  concurrency: number;
  onConcurrency: (n: number) => void;
  estimate: CallEstimate;
  busy: boolean;
  error: string | null;
  onNext: () => void;
}

export function UploadStep(p: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const usable = p.episodes.filter((e) => !e.error);
  const set = (patch: Partial<ContextForm>) => p.onContext({ ...p.context, ...patch });

  return (
    <div className="space-y-4">
      <Section title="1. Pliki .srt">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            p.onAddFiles([...e.dataTransfer.files]);
          }}
          onClick={() => input.current?.click()}
          className={`cursor-pointer rounded border-2 border-dashed p-6 text-center text-sm ${over ? "border-neutral-900 bg-neutral-100" : "border-neutral-300"}`}
        >
          Przeciągnij pliki .srt tutaj (cały sezon, do ~10 odcinków) albo kliknij, aby wybrać.
          <input ref={input} type="file" accept=".srt" multiple hidden onChange={(e) => p.onAddFiles([...(e.target.files ?? [])])} />
        </div>
        {p.episodes.length > 0 && (
          <>
            <ol className="divide-y divide-neutral-200 rounded border border-neutral-200 text-sm">
              {p.episodes.map((e, i) => (
                <li key={e.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="w-6 text-neutral-500">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate">{e.fileName}</span>
                  {e.error ? (
                    <span className="text-red-700">{e.error}</span>
                  ) : (
                    <span className="text-neutral-500">
                      {e.entries.length} wpisów · {e.encoding}
                      {e.warnings.length > 0 && ` · ${e.warnings.length} uwag do pliku`}
                    </span>
                  )}
                  <Button variant="secondary" disabled={i === 0} onClick={() => p.onMove(i, i - 1)} aria-label="Wyżej">↑</Button>
                  <Button variant="secondary" disabled={i === p.episodes.length - 1} onClick={() => p.onMove(i, i + 1)} aria-label="Niżej">↓</Button>
                  <Button variant="danger" onClick={() => p.onRemove(i)} aria-label="Usuń">×</Button>
                </li>
              ))}
            </ol>
            <Button variant="secondary" onClick={p.onAutoSort}>Ułóż automatycznie wg numerów odcinków</Button>
          </>
        )}
      </Section>

      <Section title="Kontekst">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tytuł serialu">
            <input className={inputClass} value={p.context.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Forma zwrotów">
            <select className={inputClass} value={p.context.addressForm} onChange={(e) => set({ addressForm: e.target.value })}>
              <option value="">dobierz wg kontekstu</option>
              <option value="ty">ty</option>
              <option value="Pan/Pani">Pan/Pani</option>
            </select>
          </Field>
        </div>
        <Field label="Krótki opis i ton" hint="np. brytyjski czarny humor, lata 60.">
          <textarea className={inputClass} rows={2} value={p.context.tone} onChange={(e) => set({ tone: e.target.value })} />
        </Field>
        <Field label="Uwagi" hint="dowolne wskazówki dla tłumacza">
          <textarea className={inputClass} rows={2} value={p.context.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={p.context.keepProperNames} onChange={(e) => set({ keepProperNames: e.target.checked })} />
          Zostaw nazwy własne bez tłumaczenia
        </label>
      </Section>

      <Section title="Glosariusz">
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-start gap-2">
            <input type="radio" checked={p.mode === "auto"} onChange={() => p.onMode("auto")} className="mt-1" />
            <span><b>Wyciągnij automatycznie</b> z napisów (dodatkowe zapytanie do modelu). Możesz też dopisać własne pozycje poniżej.</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" checked={p.mode === "manual"} onChange={() => p.onMode("manual")} className="mt-1" />
            <span><b>Tylko mój glosariusz</b>, bez zapytania do modelu (mniej zapytań, zadziała też na limitach darmowego planu).</span>
          </label>
        </div>
        <Field label="Własne pozycje" hint="po jednej w linii: „Raven = Kruk | uwaga” albo „Alfie: opis postaci”">
          <textarea className={`${inputClass} font-mono`} rows={4} value={p.manualText} onChange={(e) => p.onManualText(e.target.value)} />
        </Field>
      </Section>

      <Section title="Łamanie linii">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={p.autoWrap} onChange={(e) => p.onAutoWrap(e.target.checked)} className="mt-1" />
          <span>
            <b>Łam długie linie automatycznie</b> (domyślnie wyłączone). Zmienia tylko wpisy z linią dłuższą niż 42 znaki lub
            z więcej niż dwiema liniami; reszta zostaje tak, jak podzielił ją model. W podglądzie zobaczysz, co zmieniono, i możesz to przełączyć też w kroku 4.
          </span>
        </label>
      </Section>

      <Section title="Klucz API Gemini">
        <Field label="Klucz" hint="trzymany tylko w pamięci tej karty i wysyłany przy zapytaniach; nie jest zapisywany">
          <input type="password" autoComplete="off" className={inputClass} value={p.apiKey} onChange={(e) => p.onApiKey(e.target.value)} />
        </Field>
        <Field label="Równoległe odcinki" hint="mniej = łagodniej dla limitów zapytań na minutę">
          <input type="number" min={1} max={5} className={`${inputClass} w-24`} value={p.concurrency} onChange={(e) => p.onConcurrency(Math.min(5, Math.max(1, Number(e.target.value) || 1)))} />
        </Field>
      </Section>

      {usable.length > 0 && (
        <Notice>
          Szacunkowo {p.estimate.total} zapytań do API ({p.estimate.translate} tłumaczenie
          {p.estimate.glossary > 0 ? ` + ${p.estimate.glossary} glosariusz` : ""}), plus ewentualne ponowienia. Zużycie tokenów pokażemy po zakończeniu.
        </Notice>
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <Button disabled={usable.length === 0 || !p.apiKey.trim() || p.busy} onClick={p.onNext}>
        {p.busy ? "Analizuję napisy…" : p.mode === "auto" ? "Dalej: przygotuj glosariusz" : "Dalej: sprawdź glosariusz"}
      </Button>
    </div>
  );
}
