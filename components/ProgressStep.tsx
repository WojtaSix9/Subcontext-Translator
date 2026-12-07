"use client";
import type { LoadedEpisode } from "@/lib/app/files";
import { summarizeEpisode } from "@/lib/app/session";
import type { EpisodeResult } from "@/lib/pipeline/episode";
import { Bar, Button, Notice, Section } from "./ui";

export interface Live {
  done: number;
  total: number;
}

interface Props {
  episodes: LoadedEpisode[];
  results: Map<string, EpisodeResult>;
  live: Record<string, Live>;
  running: boolean;
  fatal: string | null;
  onCancel: () => void;
  onRetryAll: () => void;
  onRetryEpisode: (id: string) => void;
  onShowResult: () => void;
}

export function ProgressStep({ episodes, results, live, running, fatal, onCancel, onRetryAll, onRetryEpisode, onShowResult }: Props) {
  const rows = episodes.filter((e) => !e.error).map((e) => {
    const s = summarizeEpisode(results.get(e.id), e.entries.length);
    const l = live[e.id];
    const done = running && l ? l.done : s.ok + s.untranslated;
    return { e, s, done };
  });
  const total = rows.reduce((n, r) => n + r.e.entries.length, 0);
  const done = rows.reduce((n, r) => n + r.done, 0);
  const incomplete = rows.some((r) => !r.s.complete);
  const anyDone = rows.some((r) => r.s.ok > 0);

  return (
    <div className="space-y-4">
      <Section title="3. Postęp">
        <div className="text-sm">Razem: {done} / {total} wpisów</div>
        <Bar value={done} max={total} />
        <ul className="space-y-3">
          {rows.map(({ e, s, done: d }) => (
            <li key={e.id} className="space-y-1 text-sm">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{e.fileName}</span>
                <span className="text-neutral-500">{d} / {e.entries.length}</span>
                {!running && !s.complete && <Button variant="secondary" onClick={() => onRetryEpisode(e.id)}>Ponów odcinek</Button>}
              </div>
              <Bar value={d} max={e.entries.length} />
              {!running && (s.failed > 0 || s.untranslated > 0 || s.pending > 0) && (
                <div className="text-amber-800">
                  {s.failed > 0 && `${s.failed} wpisów nieudanych (zostaną w oryginale). `}
                  {s.untranslated > 0 && `${s.untranslated} wpisów bez tłumaczenia. `}
                  {s.pending > 0 && `${s.pending} niewykonanych.`}
                </div>
              )}
              {results.get(e.id)?.failedBatches.map((b, i) => (
                <div key={i} className="text-red-800">Paczka {b.from + 1}–{b.to + 1}: {b.message}</div>
              ))}
            </li>
          ))}
        </ul>
        {fatal && <Notice tone="error">{fatal}</Notice>}
        <div className="flex flex-wrap gap-2">
          {running ? (
            <Button variant="danger" onClick={onCancel}>Anuluj</Button>
          ) : (
            <>
              {incomplete && <Button variant="secondary" onClick={onRetryAll}>Ponów / wznów nieukończone</Button>}
              <Button disabled={!anyDone} onClick={onShowResult}>Pokaż wynik →</Button>
            </>
          )}
        </div>
      </Section>
    </div>
  );
}
