"use client";
import { BookOpenText, Check, DownloadSimple, Translate, UploadSimple } from "@phosphor-icons/react";

export type Step = "upload" | "glossary" | "progress" | "result";

const STEPS = [
  { id: "upload", label: "Pliki i kontekst", icon: UploadSimple },
  { id: "glossary", label: "Glosariusz", icon: BookOpenText },
  { id: "progress", label: "Tłumaczenie", icon: Translate },
  { id: "result", label: "Wynik", icon: DownloadSimple },
] as const;

interface Props {
  step: Step;
  canGo: (s: Step) => boolean;
  locked: boolean;
  onGo: (s: Step) => void;
}

export function Stepper({ step, canGo, locked, onGo }: Props) {
  const current = STEPS.findIndex((s) => s.id === step);
  return (
    <nav aria-label="Kroki" className="flex flex-wrap gap-2">
      {STEPS.map((s, i) => {
        const active = s.id === step;
        const done = i < current && canGo(s.id);
        const Icon = done ? Check : s.icon;
        return (
          <button
            key={s.id}
            type="button"
            aria-current={active ? "step" : undefined}
            disabled={!canGo(s.id) || (locked && s.id !== "progress")}
            onClick={() => onGo(s.id)}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "border-brand bg-brand text-white"
                : "border-line bg-paper text-ink hover:bg-brand-soft disabled:text-ink-faint disabled:hover:bg-paper"
            } disabled:cursor-not-allowed`}
          >
            <Icon size={16} weight="bold" />
            <span className="tnum">{i + 1}.</span> {s.label}
          </button>
        );
      })}
    </nav>
  );
}
