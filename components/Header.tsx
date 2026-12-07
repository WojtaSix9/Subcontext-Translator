"use client";
import { GithubLogo } from "@phosphor-icons/react";
import { REPO } from "@/lib/links";
import { Logo } from "./Logo";

export type View = "translate" | "compare";

const TABS: { id: View; label: string }[] = [
  { id: "translate", label: "Tłumacz" },
  { id: "compare", label: "Porównaj" },
];

export function Header({ view, onView }: { view: View; onView: (v: View) => void }) {
  return (
    <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
      <a href="/" aria-label="subcontext, strona główna">
        <Logo />
      </a>
      <nav aria-label="Widok" className="flex items-center gap-1 text-sm whitespace-nowrap">
        {TABS.map((t) => (
          <a
            key={t.id}
            href="#app"
            aria-current={view === t.id ? "page" : undefined}
            onClick={() => onView(t.id)}
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${view === t.id ? "bg-brand-soft text-brand-deep" : "text-ink-soft hover:bg-mist hover:text-ink"}`}
          >
            {t.label}
          </a>
        ))}
        <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-ink-soft hover:bg-mist hover:text-ink">
          <GithubLogo size={18} weight="bold" />
          <span className="hidden sm:inline">Kod źródłowy</span>
          <span className="sr-only sm:hidden">Kod źródłowy</span>
        </a>
      </nav>
    </header>
  );
}
