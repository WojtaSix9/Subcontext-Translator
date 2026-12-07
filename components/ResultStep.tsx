"use client";
import { useMemo, useState } from "react";
import { outputFileName, type LoadedEpisode } from "@/lib/app/files";
import { outputSrt, previewRows, summarizeEpisode } from "@/lib/app/session";
import { buildZip } from "@/lib/app/zip";
import type { Glossary } from "@/lib/llm/schemas";
import type { Usage } from "@/lib/llm/provider";
import type { EpisodeResult } from "@/lib/pipeline/episode";
import { Button, Notice, Section } from "./ui";

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  episodes: LoadedEpisode[];
  results: Map<string, EpisodeResult>;
  glossary: Glossary;
  usage: Usage;
  calls: number;
  autoWrap: boolean;
  onAutoWrap: (v: boolean) => void;
  onBack: () => void;
}

export function ResultStep({ episodes, results, glossary, usage, calls, autoWrap, onAutoWrap, onBack }: Props) {
  const available = episodes.filter((e) => results.has(e.id));
  const [selected, setSelected] = useState(available[0]?.id ?? "");
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const ep = available.find((e) => e.id === selected) ?? available[0];
  const rows = useMemo(() => (ep ? previewRows(ep, results.get(ep.id), glossary.terms, { wrap: autoWrap }) : []), [ep, results, glossary.terms, autoWrap]);
  const shown = onlyWarnings ? rows.filter((r) => r.warnings.length > 0 || r.status !== "ok") : rows;
  const warnCount = rows.filter((r) => r.warnings.length > 0).length;
  const incomplete = available.filter((e) => !summarizeEpisode(results.get(e.id), e.entries.length).complete);

  const downloadOne = (e: LoadedEpisode) => download(outputFileName(e.fileName), outputSrt(e, results.get(e.id)!, { wrap: autoWrap }), "application/x-subrip;charset=utf-8");
  const downloadZip = async () =>
    download("subcontext-pl.zip", await buildZip(available.map((e) => ({ name: outputFileName(e.fileName), content: outputSrt(e, results.get(e.id)!, { wrap: autoWrap }) }))), "application/zip");

  return (
    <div className="space-y-4">
      <Section title="4. Wynik">
        {incomplete.length > 0 && (
          <Notice tone="warn">
            Nie wszystkie odcinki są kompletne ({incomplete.map((e) => e.fileName).join(", ")}). Nieprzetłumaczone wpisy zostają w oryginale, a numery i timecody są zawsze zachowane.
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={downloadZip} disabled={available.length === 0}>Pobierz wszystko (ZIP)</Button>
          <Button variant="secondary" onClick={onBack}>← Postęp</Button>
          <span className="text-sm text-neutral-500">
            Zapytań: {calls} · tokeny: {usage.inputTokens ?? 0} wejście / {usage.outputTokens ?? 0} wyjście
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select className="rounded border border-neutral-300 px-2 py-1.5" value={ep?.id ?? ""} onChange={(e) => setSelected(e.target.value)}>
            {available.map((e) => <option key={e.id} value={e.id}>{e.fileName}</option>)}
          </select>
          {ep && <Button variant="secondary" onClick={() => downloadOne(ep)}>Pobierz {outputFileName(ep.fileName)}</Button>}
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={autoWrap} onChange={(e) => onAutoWrap(e.target.checked)} />
            Łam długie linie ({rows.filter((r) => r.rewrapped).length} zmian)
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={onlyWarnings} onChange={(e) => setOnlyWarnings(e.target.checked)} />
            Tylko z ostrzeżeniami ({warnCount})
          </label>
        </div>
        <div className="max-h-[32rem] overflow-auto rounded border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-neutral-100 text-left">
              <tr><th className="px-2 py-1">#</th><th className="px-2 py-1">Czas</th><th className="px-2 py-1">Oryginał</th><th className="px-2 py-1">Tłumaczenie</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.index} className="border-t border-neutral-100 align-top">
                  <td className="px-2 py-1 text-neutral-500">{r.index}</td>
                  <td className="px-2 py-1 whitespace-nowrap text-neutral-500">{r.start}<br />{r.end}</td>
                  <td className="px-2 py-1 whitespace-pre-wrap">{r.source}</td>
                  <td className="px-2 py-1 whitespace-pre-wrap">
                    {r.translation}
                    {r.rewrapped && (
                      <div className="mt-1 border-l-2 border-sky-300 pl-2 text-xs text-sky-800">
                        zmieniono łamanie, model zwrócił:
                        <div className="whitespace-pre-wrap text-neutral-500">{r.modelTranslation}</div>
                      </div>
                    )}
                    {r.status !== "ok" && <div className="text-red-700">⚠ nie przetłumaczono ({r.status})</div>}
                    {r.warnings.map((w) => <div key={w.code} className="text-amber-700">⚠ {w.message}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
