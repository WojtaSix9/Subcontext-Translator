import { GithubLogo } from "@phosphor-icons/react/dist/ssr";
import { Logo } from "./Logo";

export const REPO = "https://github.com/WojtaSix9/Subcontext-Translator";

export function Header() {
  return (
    <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
      <a href="/" aria-label="subcontext, strona główna">
        <Logo />
      </a>
      <nav className="flex items-center gap-1 text-sm whitespace-nowrap">
        <a href="#app" className="rounded-lg px-3 py-1.5 text-ink-soft hover:bg-mist hover:text-ink">
          Tłumacz
        </a>
        <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-ink-soft hover:bg-mist hover:text-ink">
          <GithubLogo size={18} weight="bold" />
          <span className="hidden sm:inline">Kod źródłowy</span>
          <span className="sr-only sm:hidden">Kod źródłowy</span>
        </a>
      </nav>
    </header>
  );
}
