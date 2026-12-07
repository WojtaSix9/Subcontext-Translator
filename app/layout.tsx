import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "subcontext",
  description: "Context-aware subtitle translator (EN → PL).",
};

const REPO = "https://github.com/WojtaSix9/Subcontext-Translator";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>
        {children}
        <footer className="mx-auto max-w-4xl px-6 pb-8 text-xs text-neutral-500">
          subcontext · wolne oprogramowanie na licencji AGPL-3.0 ·{" "}
          <a className="underline" href={REPO} target="_blank" rel="noreferrer">kod źródłowy</a>
          <br />
          Używaj tylko do plików, do których masz prawo. Klucz API nie jest zapisywany na serwerze.
        </footer>
      </body>
    </html>
  );
}
