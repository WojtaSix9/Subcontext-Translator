"use client";
import { ArrowDown, Columns, FileText, UploadSimple } from "@phosphor-icons/react";
import { useMemo, useRef, useState } from "react";
import { alignEntries, compareStats, wordDiff, type CompareRow, type Seg } from "@/lib/app/compare";
import { decodeSrtBytes, parseSrt, type SrtEntry } from "@/lib/srt";
import { Button, Notice, Section } from "./ui";

interface Loaded {
  name: string;
  entries: SrtEntry[];
}

async function readSrt(f: File): Promise<Loaded> {
  const decoded = decodeSrtBytes(new Uint8Array(await f.arrayBuffer()));
  return { name: f.name, entries: parseSrt(decoded.text).entries };
}

function Picker({ label, hint, file, onFile }: { label: string; hint?: string; file: Loaded | null; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-xl border border-dashed border-line p-3.5 text-sm">
      <div className="font-medium">{label}</div>
      {hint && <div className="text-xs text-ink-faint">{hint}</div>}
      <div className="mt-2 flex flex-col items-start gap-2">
        <Button variant="secondary" icon={UploadSimple} onClick={() => ref.current?.click()}>{file ? "Zmień plik" : "Wybierz plik .srt"}</Button>
        {file && (
          <span className="max-w-full truncate text-ink-soft">
            <FileText size={14} className="mr-1 inline" />
            {file.name} · {file.entries.length} wpisów
          </span>
        )}
      </div>
      <input ref={ref} type="file" accept=".srt" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </div>
  );
}

function Text({ value, segs, mark }: { value?: string; segs?: Seg[]; mark: "a" | "b" }) {
  if (value === undefined) return <span className="text-ink-faint">— brak wpisu —</span>;
  const cls = mark === "a" ? "bg-red-100 text-red-900" : "bg-emerald-100 text-emerald-900";
  return (
    <span className="whitespace-pre-wrap">
      {segs ? segs.map((s, i) => (s.changed ? <mark key={i} className={`rounded px-0.5 ${cls}`}>{s.text}</mark> : <span key={i}>{s.text}</span>)) : value}
    </span>
  );
}

const PAGE = 200;

export function CompareView() {
  const [a, setA] = useState<Loaded | null>(null);
  const [b, setB] = useState<Loaded | null>(null);
  const [ref, setRef] = useState<Loaded | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const [showRef, setShowRef] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);

  const load = (set: (l: Loaded) => void) => async (f: File) => {
    if (!/\.srt$/i.test(f.name)) return setError("To nie jest plik .srt.");
    const l = await readSrt(f);
    if (l.entries.length === 0) return setError(`W pliku ${f.name} nie znaleziono żadnych wpisów.`);
    setError(null);
    setLimit(PAGE);
    set(l);
  };

  const rows = useMemo(() => (a && b ? alignEntries(a.entries, b.entries, ref?.entries) : []), [a, b, ref]);
  const stats = useMemo(() => compareStats(rows), [rows]);
  const shown = useMemo(() => (onlyDiff ? rows.filter((r) => !r.same) : rows), [rows, onlyDiff]);
  const visible = shown.slice(0, limit);
  const diffIdx = useMemo(() => rows.map((r, i) => (r.same ? -1 : i)).filter((i) => i >= 0), [rows]);
  const cols = ref && showRef ? "md:grid-cols-[8rem_1fr_1fr_1fr]" : "md:grid-cols-[8rem_1fr_1fr]";

  const diff = (r: CompareRow) => (highlight && r.a !== undefined && r.b !== undefined && !r.same ? wordDiff(r.a, r.b) : null);

  function nextDiff() {
    const first = shown.findIndex((r) => !r.same);
    if (first >= limit) setLimit(first + PAGE);
    setTimeout(() => document.querySelector<HTMLElement>("[data-diff='1']")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }

  return (
    <div className="space-y-5">
      <Section title="Porównaj napisy" icon={Columns} description="Wrzuć dwa pliki .srt, np. tłumaczenie bez kontekstu i z kontekstem. Działa w przeglądarce, nic nie jest wysyłane.">
        <div className="grid gap-3 md:grid-cols-3">
          <Picker label="Plik A" file={a} onFile={load(setA)} />
          <Picker label="Plik B" file={b} onFile={load(setB)} />
          <Picker label="Oryginał (opcjonalnie)" hint="angielski plik jako dodatkowa kolumna" file={ref} onFile={load(setRef)} />
        </div>
        {error && <Notice tone="error">{error}</Notice>}
      </Section>

      {a && b && (
        <Section title="Porównanie" icon={Columns}>
          <div className="tnum flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span>Wpisów: <b>{stats.total}</b></span>
            <span>Identycznych: <b>{stats.identical}</b></span>
            <span>Różnych: <b>{stats.different}</b></span>
            {stats.onlyA + stats.onlyB > 0 && <span className="text-warn">Bez pary (inne timecody): <b>{stats.onlyA + stats.onlyB}</b></span>}
          </div>
          {stats.onlyA + stats.onlyB > 0 && (
            <Notice tone="warn">Część wpisów ma inne timecody w obu plikach, więc nie ma dla nich pary. Pokazuję je osobno, bez zgadywania dopasowania.</Notice>
          )}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-brand" checked={onlyDiff} onChange={(e) => { setOnlyDiff(e.target.checked); setLimit(PAGE); }} />
              Tylko różnice
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-brand" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} />
              Pokaż różnice w słowach (podświetlenie)
            </label>
            {ref && (
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-brand" checked={showRef} onChange={(e) => setShowRef(e.target.checked)} />
                Pokaż oryginał
              </label>
            )}
            {diffIdx.length > 0 && <Button variant="secondary" icon={ArrowDown} onClick={nextDiff}>Do pierwszej różnicy</Button>}
          </div>

          <div className="overflow-hidden rounded-xl border border-line text-sm">
            <div className={`hidden gap-3 border-b border-line bg-mist px-3 py-2 text-xs font-medium text-ink-soft md:grid ${cols}`}>
              <span>Wpis</span>
              {ref && showRef && <span>Oryginał</span>}
              <span className="truncate">A: {a.name}</span>
              <span className="truncate">B: {b.name}</span>
            </div>
            <ul className="divide-y divide-line">
              {visible.map((r, i) => {
                const d = diff(r);
                return (
                  <li key={`${r.start}-${r.end}-${i}`} data-diff={!r.same ? "1" : undefined} className={`grid gap-1 px-3 py-2.5 md:gap-3 ${cols} ${r.same ? "" : "bg-amber-50/60"}`}>
                    <div className="tnum text-xs text-ink-faint">
                      #{r.index}
                      <div>{r.start}</div>
                    </div>
                    {ref && showRef && <div className="text-ink-soft whitespace-pre-wrap">{r.ref ?? ""}</div>}
                    <div><span className="text-xs text-ink-faint md:hidden">A: </span><Text value={r.a} segs={d?.a} mark="a" /></div>
                    <div><span className="text-xs text-ink-faint md:hidden">B: </span><Text value={r.b} segs={d?.b} mark="b" /></div>
                  </li>
                );
              })}
            </ul>
          </div>
          {shown.length === 0 && <Notice tone="ok">Brak różnic: oba pliki mają identyczne teksty.</Notice>}
          {shown.length > visible.length && (
            <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>Pokaż więcej ({shown.length - visible.length} pozostało)</Button>
          )}
        </Section>
      )}
    </div>
  );
}
