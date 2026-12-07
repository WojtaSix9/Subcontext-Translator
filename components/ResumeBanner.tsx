"use client";
import { ArrowCounterClockwise, Trash } from "@phosphor-icons/react";
import type { SessionSummary } from "@/lib/app/persist";
import { Button, Notice } from "./ui";

export function ResumeBanner({ summary, onResume, onDiscard }: { summary: SessionSummary; onResume: () => void; onDiscard: () => void }) {
  const when = new Date(summary.savedAt).toLocaleString("pl-PL");
  return (
    <Notice tone="info">
      <div className="space-y-3">
        <div>
          <strong>Znaleziono zapisany postęp</strong> z {when}: {summary.episodes} odc., {summary.doneEntries} / {summary.entries} wpisów gotowych.
          <span className="block text-ink-faint">Zapis jest tylko w tej przeglądarce. Klucza API nie zapisujemy, wkleisz go ponownie.</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={ArrowCounterClockwise} onClick={onResume}>Wznów</Button>
          <Button variant="secondary" icon={Trash} onClick={onDiscard}>Usuń zapis</Button>
        </div>
      </div>
    </Notice>
  );
}
