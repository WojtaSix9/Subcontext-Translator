"use client";
import { Cpu } from "@phosphor-icons/react";
import type { DailyUsage } from "@/lib/app/usage";

export interface ModelInfoData {
  model: string | null;
  fallbackModel: string | null;
}

interface Props {
  info: ModelInfoData | null;
  /** Modele, które faktycznie odpowiedziały w tej sesji (liczba udanych zapytań). */
  used: Record<string, number>;
  today: DailyUsage;
}

const LIMITS_DOCS = "https://ai.google.dev/gemini-api/docs/rate-limits";

const entries = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1]);

export function ModelInfo({ info, used, today }: Props) {
  if (!info?.model) return null;
  const session = entries(used);
  const day = entries(today.calls);
  return (
    <div className="rounded-xl border border-line bg-paper p-3.5 text-sm" aria-label="Informacje o modelu">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Cpu size={16} weight="bold" className="text-brand" />
          Model: <code className="rounded bg-mist px-1.5 py-0.5 text-[13px]">{info.model}</code>
        </span>
        {info.fallbackModel && (
          <span className="text-ink-soft">
            zapasowy: <code className="rounded bg-mist px-1.5 py-0.5 text-[13px]">{info.fallbackModel}</code>
          </span>
        )}
      </div>
      {(session.length > 0 || day.length > 0) && (
        <div className="tnum mt-2 space-y-0.5 text-ink-soft">
          {session.length > 0 && <div>W tej sesji odpowiedział: {session.map(([m, n]) => `${m} (${n})`).join(", ")}</div>}
          {day.length > 0 && <div>Dziś z tej przeglądarki: {day.map(([m, n]) => `${m}: ${n} zapytań`).join(", ")}</div>}
        </div>
      )}
      <p className="mt-2 text-xs text-ink-faint">
        Licznik liczy tylko udane zapytania z tej przeglądarki (dzień wg czasu pacyficznego, o północy Google zeruje dzienne limity). Google nie podaje przez API, ile limitu zostało: aktualne limity i zużycie sprawdzisz w Google AI Studio (zakładka Rate limit) oraz w{" "}
        <a className="underline" href={LIMITS_DOCS} target="_blank" rel="noreferrer">dokumentacji limitów</a>.
      </p>
    </div>
  );
}
