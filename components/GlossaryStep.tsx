"use client";
import { ArrowLeft, BookOpenText, Plus, Rocket, Trash, UsersThree, Article, Quotes } from "@phosphor-icons/react";
import type { Glossary } from "@/lib/llm/schemas";
import { Button, Notice, Section, inputClass } from "./ui";

interface Props {
  glossary: Glossary;
  onChange: (g: Glossary) => void;
  ignored: string[];
  notices: string[];
  onBack: () => void;
  onApprove: () => void;
}

function Cell({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input className={inputClass} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function GlossaryStep({ glossary: g, onChange, ignored, notices, onBack, onApprove }: Props) {
  const upd = (patch: Partial<Glossary>) => onChange({ ...g, ...patch });
  const setAt = <T,>(list: T[], i: number, item: T) => list.map((x, j) => (j === i ? item : x));
  const del = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);

  return (
    <div className="space-y-5">
      {ignored.length > 0 && <Notice tone="warn">Nie zrozumiałem linii z własnego glosariusza: {ignored.join(" | ")}</Notice>}
      {notices.map((n) => <Notice key={n}>{n}</Notice>)}

      <Section title="Streszczenie serialu" icon={Quotes} description="Krótki opis fabuły i świata. Model używa go jako tła.">
        <textarea className={inputClass} rows={3} value={g.series_summary} onChange={(e) => upd({ series_summary: e.target.value })} />
      </Section>

      <Section title="Terminy" icon={BookOpenText} description="Jak tłumaczyć nazwy i pojęcia. Puste wiersze są pomijane.">
        <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm">
          <thead><tr className="text-left text-ink-faint"><th>Oryginał</th><th>Tłumaczenie</th><th>Uwaga</th><th /></tr></thead>
          <tbody>
            {g.terms.map((t, i) => (
              <tr key={i}>
                <td className="pr-2 pb-1"><Cell value={t.source} onChange={(v) => upd({ terms: setAt(g.terms, i, { ...t, source: v }) })} /></td>
                <td className="pr-2 pb-1"><Cell value={t.target} onChange={(v) => upd({ terms: setAt(g.terms, i, { ...t, target: v }) })} /></td>
                <td className="pr-2 pb-1"><Cell value={t.note} onChange={(v) => upd({ terms: setAt(g.terms, i, { ...t, note: v }) })} /></td>
                <td className="pb-1"><Button variant="danger" icon={Trash} onClick={() => upd({ terms: del(g.terms, i) })} aria-label="Usuń termin" className="!px-2" /></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <Button variant="secondary" icon={Plus} onClick={() => upd({ terms: [...g.terms, { source: "", target: "", note: "" }] })}>Dodaj termin</Button>
      </Section>

      <Section title="Postacie" icon={UsersThree}>
        <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm">
          <thead><tr className="text-left text-ink-faint"><th>Imię</th><th>Opis</th><th>Zwroty (kto do kogo: ty/Pan)</th><th /></tr></thead>
          <tbody>
            {g.characters.map((c, i) => (
              <tr key={i}>
                <td className="pr-2 pb-1"><Cell value={c.name} onChange={(v) => upd({ characters: setAt(g.characters, i, { ...c, name: v }) })} /></td>
                <td className="pr-2 pb-1"><Cell value={c.notes} onChange={(v) => upd({ characters: setAt(g.characters, i, { ...c, notes: v }) })} /></td>
                <td className="pr-2 pb-1"><Cell value={c.address_forms} onChange={(v) => upd({ characters: setAt(g.characters, i, { ...c, address_forms: v }) })} /></td>
                <td className="pb-1"><Button variant="danger" icon={Trash} onClick={() => upd({ characters: del(g.characters, i) })} aria-label="Usuń postać" className="!px-2" /></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <Button variant="secondary" icon={Plus} onClick={() => upd({ characters: [...g.characters, { name: "", notes: "", address_forms: "" }] })}>Dodaj postać</Button>
      </Section>

      <Section title="Streszczenia odcinków" icon={Article} description="Streszczenie poprzedniego odcinka trafia do kontekstu następnego.">
        {g.episode_summaries.map((s, i) => (
          <div key={s.episode} className="space-y-1">
            <div className="text-sm font-medium">{s.episode}</div>
            <textarea className={inputClass} rows={2} value={s.summary} onChange={(e) => upd({ episode_summaries: setAt(g.episode_summaries, i, { ...s, summary: e.target.value }) })} />
          </div>
        ))}
      </Section>

      <div className="flex gap-2">
        <Button variant="secondary" icon={ArrowLeft} onClick={onBack}>Wstecz</Button>
        <Button icon={Rocket} onClick={onApprove}>Zatwierdź i tłumacz</Button>
      </div>
    </div>
  );
}
