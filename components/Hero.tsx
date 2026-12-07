import { ArrowDown, BookOpenText, Clock, Key } from "@phosphor-icons/react/dist/ssr";

const LINES = [
  { t: "00:12:04,300", e: "00:12:06,120", en: "Mara, the Lamp is out again.", pl: "Mara, Latarnia znowu zgasła." },
  { t: "00:12:06,520", e: "00:12:08,640", en: "Captain Odell will have my head.", pl: "Kapitan Odell urwie mi głowę." },
];

/** Hero pokazuje to, co robi aplikacja: wpis z oryginalnym timecodem, tłumaczenie i terminy z glosariusza. */
function SampleCard() {
  return (
    <div className="rounded-2xl border border-line bg-paper p-4 shadow-[0_20px_50px_-24px_rgba(40,93,245,0.35)]" aria-label="Przykład tłumaczenia dwóch wpisów">
      <ol className="space-y-3">
        {LINES.map((l, i) => (
          <li key={l.t} className="rounded-xl bg-mist p-3.5">
            <div className="tnum flex items-center gap-1.5 text-xs text-ink-faint">
              <Clock size={13} weight="bold" />
              {l.t} → {l.e}
            </div>
            <p className="mt-2 text-sm text-ink-faint">{l.en}</p>
            <p className="reveal-pl mt-1 text-[15px] font-medium" style={{ animationDelay: `${0.7 + i * 0.5}s` }}>
              {l.pl}
            </p>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        {["the Lamp → Latarnia", "Captain Odell → kapitan Odell", "ty"].map((c) => (
          <span key={c} className="rounded-full bg-brand-soft px-2.5 py-1 font-medium text-brand-deep">
            {c}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 right-0 h-[28rem] w-[44rem] max-w-full rounded-full bg-brand-soft opacity-70 blur-3xl"
      />
      <div className="relative mx-auto grid max-w-5xl items-center gap-10 px-6 pt-8 pb-16 md:grid-cols-[1.1fr_0.9fr] md:pt-14 md:pb-20">
        <div>
          <h1 className="text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.045em] text-balance md:text-[3.25rem]">
            Napisy do całego sezonu, w jednym tonie.
          </h1>
          <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-ink-soft">
            Wgraj pliki SRT, podaj kontekst serialu i zatwierdź wspólny glosariusz. Dostajesz polskie napisy z oryginalnymi numerami i timecodami.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="#app"
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-deep"
            >
              Zacznij tłumaczyć
              <ArrowDown size={16} weight="bold" />
            </a>
            <span className="text-sm text-ink-faint">Wystarczy plik SRT i klucz API.</span>
          </div>
          <ul className="mt-9 space-y-2.5 text-sm text-ink-soft">
            <li className="flex items-center gap-2.5">
              <Clock size={18} weight="bold" className="text-brand" />
              Numery i timecody zostają dokładnie takie, jak w pliku
            </li>
            <li className="flex items-center gap-2.5">
              <BookOpenText size={18} weight="bold" className="text-brand" />
              Te same nazwy i formy zwrotów w każdym odcinku
            </li>
            <li className="flex items-center gap-2.5">
              <Key size={18} weight="bold" className="text-brand" />
              Klucz API trzymasz tylko w otwartej karcie
            </li>
          </ul>
        </div>
        <SampleCard />
      </div>
    </section>
  );
}
