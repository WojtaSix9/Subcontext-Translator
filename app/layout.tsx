import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { REPO } from "@/components/Header";
import "./globals.css";

export const metadata = {
  title: "subcontext",
  description: "Context-aware subtitle translator (EN → PL).",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>
        {children}
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between">
            <Logo />
            <p className="max-w-xl">
              Wolne oprogramowanie na licencji AGPL-3.0,{" "}
              <a className="underline decoration-line underline-offset-2 hover:text-ink" href={REPO} target="_blank" rel="noreferrer">
                kod źródłowy
              </a>
              . Używaj tylko do plików, do których masz prawo. Klucz API nie jest zapisywany na serwerze.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
