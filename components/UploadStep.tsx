"use client";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CaretDown,
  BookOpenText,
  FileText,
  Key,
  Lightning,
  SlidersHorizontal,
  TextAlignLeft,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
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
  onStartNow: () => void;
}

export function UploadStep(p: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const usable = p.episodes.filter((e) => !e.error);
  const set = (patch: Partial<ContextForm>) => p.onContext({ ...p.context, ...patch });
  const ready = usable.length > 0 && p.apiKey.trim().length > 0 && !p.busy;

  return (
    <div className="space-y-5">
      <Section title="Pliki .srt" icon={FileText} description="Jeden odcinek albo cały sezon (do około 10). Kolejność wykrywam z nazw plików.">
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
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
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm transition-colors ${
            over ? "border-brand bg-brand-soft" : "border-line bg-mist hover:border-brand/50"
          }`}
        >
          <UploadSimple size={26} weight="bold" className="text-brand" />
          <span>
            <b className="font-medium">Przeciągnij pliki .srt</b> albo kliknij, aby wybrać
          </span>
          <input ref={input} type="file" accept=".srt" multiple hidden onChange={(e) => p.onAddFiles([...(e.target.files ?? [])])} />
        </div>
        {p.episodes.length > 0 && (
          <>
            <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm">
              {p.episodes.map((e, i) => (
                <li key={e.id} className="flex items-center gap-2 bg-paper px-3 py-2.5">
                  <span className="tnum w-6 text-ink-faint">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{e.fileName}</span>
                  {e.error ? (
                    <span className="text-bad">{e.error}</span>
                  ) : (
                    <span className="tnum hidden text-ink-faint sm:inline">
                      {e.entries.length} wpisów · {e.encoding}
                      {e.warnings.length > 0 && ` · ${e.warnings.length} uwag do pliku`}
                    </span>
                  )}
                  <Button variant="secondary" icon={ArrowUp} disabled={i === 0} onClick={() => p.onMove(i, i - 1)} aria-label="Przenieś wyżej" className="!px-2" />
                  <Button variant="secondary" icon={ArrowDown} disabled={i === p.episodes.length - 1} onClick={() => p.onMove(i, i + 1)} aria-label="Przenieś niżej" className="!px-2" />
                  <Button variant="danger" icon={X} onClick={() => p.onRemove(i)} aria-label="Usuń plik" className="!px-2" />
                </li>
              ))}
            </ol>
            <Button variant="secondary" onClick={p.onAutoSort}>Ułóż wg numerów odcinków</Button>
          </>
        )}
      </Section>
<Section title="Klucz API Gemini" icon={Key} description="Potrzebny do startu. Trzymany tylko w pamięci tej karty i wysyłany przy zapytaniach, nigdzie go nie zapisujemy.">
        <Field label="Klucz">
          <input type="password" autoComplete="off" className={inputClass} value={p.apiKey} onChange={(e) => p.onApiKey(e.target.value)} />
        </Field>
        <Field label="Równoległe odcinki" hint="mniej = łagodniej dla limitów zapytań na minutę">
          <input
            type="number"
            min={1}
            max={5}
            className={`${inputClass} !w-24`}
            value={p.concurrency}
            onChange={(e) => p.onConcurrency(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
          />
        </Field>
      </Section>
<details className="group rounded-2xl border border-line bg-paper">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <SlidersHorizontal size={18} weight="bold" />
          </span>
          <span className="flex-1">
            <span className="block text-[15px] font-semibold tracking-[-0.02em]">Ustawienia opcjonalne</span>
            <span className="block text-sm text-ink-soft">Kontekst serialu, glosariusz i łamanie linii. Tłumaczenie działa też bez nich.</span>
          </span>
          <CaretDown size={18} weight="bold" className="text-ink-faint transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-5 border-t border-line p-5">
          <Section title="Kontekst" icon={SlidersHorizontal} description="Opcjonalnie. Im więcej wiem o serialu, tym spójniejsze tłumaczenie.">
        <div className="grid gap-4 sm:grid-cols-2">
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
        <Field label="Opis i ton" hint="np. brytyjski czarny humor, lata 60.">
          <textarea className={inputClass} rows={2} value={p.context.tone} onChange={(e) => set({ tone: e.target.value })} />
        </Field>
        <Field label="Uwagi" hint="dowolne wskazówki dla tłumacza">
          <textarea className={inputClass} rows={2} value={p.context.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={p.context.keepProperNames} onChange={(e) => set({ keepProperNames: e.target.checked })} className="size-4 accent-brand" />
          Zostaw nazwy własne bez tłumaczenia
        </label>
      </Section>
          <Section title="Glosariusz" icon={BookOpenText} description="Wspólne nazwy, postacie i streszczenia odcinków. Opcjonalnie.">
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["auto", "Wyciągnij automatycznie", "Jedno dodatkowe zapytanie do modelu. Własne pozycje poniżej mają pierwszeństwo."],
              ["manual", "Tylko mój glosariusz", "Bez zapytania do modelu, mniej zapytań (dobre na darmowym planie)."],
            ] as const
          ).map(([id, title, text]) => (
            <label
              key={id}
              className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm ${
                p.mode === id ? "border-brand bg-brand-soft" : "border-line hover:bg-mist"
              }`}
            >
              <input type="radio" name="glossary-mode" checked={p.mode === id} onChange={() => p.onMode(id)} className="mt-1 accent-brand" />
              <span>
                <b className="font-medium">{title}</b>
                <span className="mt-0.5 block text-ink-soft">{text}</span>
              </span>
            </label>
          ))}
        </div>
        <Field label="Własne pozycje" hint="po jednej w linii: „Raven = Kruk | uwaga” albo „Alfie: opis postaci”">
          <textarea className={`${inputClass} font-mono text-[13px]`} rows={4} value={p.manualText} onChange={(e) => p.onManualText(e.target.value)} />
        </Field>
      </Section>
          <Section title="Łamanie linii" icon={TextAlignLeft}>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" checked={p.autoWrap} onChange={(e) => p.onAutoWrap(e.target.checked)} className="mt-1 size-4 accent-brand" />
          <span>
            <b className="font-medium">Łam długie linie automatycznie</b>
            <span className="mt-0.5 block text-ink-soft">
              Wyłączone domyślnie. Zmienia tylko wpisy z linią dłuższą niż 42 znaki lub z więcej niż dwiema liniami. W podglądzie zobaczysz, co zmieniono, i możesz to przełączyć też na końcu.
            </span>
          </span>
        </label>
      </Section>
        </div>
      </details>

      {usable.length > 0 && (
        <Notice>
          Szacunkowo {p.estimate.total} zapytań do API ({p.estimate.translate} tłumaczenie
          {p.estimate.glossary > 0 ? `, ${p.estimate.glossary} glosariusz` : ""}), plus ewentualne ponowienia. Zużycie tokenów pokażę po zakończeniu.
        </Notice>
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!ready} onClick={p.onStartNow} icon={Lightning}>
          {p.busy ? "Przygotowuję…" : "Tłumacz od razu"}
        </Button>
        <Button variant="secondary" disabled={!ready} onClick={p.onNext} iconRight={ArrowRight}>
          Najpierw sprawdź glosariusz
        </Button>
        {!ready && !p.busy && <span className="text-sm text-ink-faint">Dodaj plik .srt i klucz API.</span>}
      </div>
    </div>
  );
}
