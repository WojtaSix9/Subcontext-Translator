"use client";
import { ArrowClockwise, ArrowRight, Stop, Translate } from "@phosphor-icons/react";
import type { LoadedEpisode } from "@/lib/app/files";
import { summarizeEpisode } from "@/lib/app/session";
import type { EpisodeResult } from "@/lib/pipeline/episode";
import { Bar, Button, Field, Notice, Section, inputClass } from "./ui";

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
  apiKey: string;
  onApiKey: (k: string) => void;
  onCancel: () => void;
  onRetryAll: () => void;
  onRetryEpisode: (id: string) => void;
  onShowResult: () => void;
}

export function ProgressStep({ episodes, results, live, running, fatal, apiKey, onApiKey, onCancel, onRetryAll, onRetryEpisode, onShowResult }: Props) {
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
    <div className="space-y-5">
      <Section title="Tłumaczenie" icon={Translate} description={running ? "Trwa tłumaczenie. Możesz anulować w dowolnym momencie." : undefined}>
        <div className="tnum text-sm font-medium">Razem: {done} / {total} wpisów</div>
        <Bar value={done} max={total} />
        <ul className="space-y-3">
          {rows.map(({ e, s, done: d }) => (
            <li key={e.id} className="space-y-1 text-sm">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{e.fileName}</span>
                <span className="tnum text-ink-faint">{d} / {e.entries.length}</span>
                {!running && !s.complete && <Button variant="secondary" icon={ArrowClockwise} disabled={!apiKey.trim()} onClick={() => onRetryEpisode(e.id)}>Ponów odcinek</Button>}
              </div>
              <Bar value={d} max={e.entries.length} />
              {!running && (s.failed > 0 || s.untranslated > 0 || s.pending > 0) && (
                <div className="text-warn">
                  {s.failed > 0 && `${s.failed} wpisów nieudanych (zostaną w oryginale). `}
                  {s.untranslated > 0 && `${s.untranslated} wpisów bez tłumaczenia. `}
                  {s.pending > 0 && `${s.pending} niewykonanych.`}
                </div>
              )}
              {results.get(e.id)?.failedBatches.map((b, i) => (
                <div key={i} className="text-bad">Paczka {b.from + 1}–{b.to + 1}: {b.message}</div>
              ))}
            </li>
          ))}
        </ul>
        {fatal && <Notice tone="error">{fatal}</Notice>}
        {!running && incomplete && !apiKey.trim() && (
          <Field label="Klucz API Gemini" hint="potrzebny, żeby wznowić; nie jest zapisywany">
            <input type="password" autoComplete="off" className={inputClass} value={apiKey} onChange={(e) => onApiKey(e.target.value)} />
          </Field>
        )}
        <div className="flex flex-wrap gap-2">
          {running ? (
            <Button variant="danger" icon={Stop} onClick={onCancel}>Anuluj</Button>
          ) : (
            <>
              {incomplete && <Button variant="secondary" icon={ArrowClockwise} disabled={!apiKey.trim()} onClick={onRetryAll}>Ponów lub wznów nieukończone</Button>}
              <Button disabled={!anyDone} iconRight={ArrowRight} onClick={onShowResult}>Pokaż wynik</Button>
            </>
          )}
        </div>
      </Section>
    </div>
  );
}
