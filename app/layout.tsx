import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "subcontext",
  description: "Context-aware subtitle translator (EN → PL).",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
