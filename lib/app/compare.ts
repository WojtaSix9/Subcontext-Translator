import { timecodeToMs, type SrtEntry } from "../srt";

export interface CompareRow {
  /** Numer wpisu z pliku A (albo B, gdy wpis jest tylko tam). */
  index: number;
  start: string;
  end: string;
  a?: string;
  b?: string;
  /** Oryginał (trzeci, opcjonalny plik). */
  ref?: string;
  /** Teksty A i B są identyczne (oba istnieją). */
  same: boolean;
  /** Wpisu nie ma po jednej ze stron (inny timecode lub brak wpisu). */
  missing?: "a" | "b";
}

export interface CompareStats {
  total: number;
  identical: number;
  different: number;
  onlyA: number;
  onlyB: number;
}

const text = (e: SrtEntry) => e.lines.join("\n");

/** Klucz wpisu: timecody + kolejny numer powtórzenia (te same timecody mogą wystąpić dwa razy). */
function keyed(entries: SrtEntry[]): Map<string, SrtEntry> {
  const seen = new Map<string, number>();
  const out = new Map<string, SrtEntry>();
  for (const e of entries) {
    const base = `${e.start}|${e.end}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.set(`${base}#${n}`, e);
  }
  return out;
}

/**
 * Łączy pliki po timecodach (aplikacja zachowuje je 1:1, więc zwykle pasują wszystkie).
 * Wpis, którego timecodu nie ma po drugiej stronie, jest oznaczony jako brakujący, bez zgadywania.
 */
export function alignEntries(a: SrtEntry[], b: SrtEntry[], ref?: SrtEntry[]): CompareRow[] {
  const ka = keyed(a);
  const kb = keyed(b);
  const kr = ref ? keyed(ref) : undefined;
  const keys = [...new Set([...ka.keys(), ...kb.keys()])];
  const first = (k: string) => (ka.get(k) ?? kb.get(k))!;
  keys.sort((x, y) => timecodeToMs(first(x).start) - timecodeToMs(first(y).start) || timecodeToMs(first(x).end) - timecodeToMs(first(y).end));
  return keys.map((k) => {
    const ea = ka.get(k);
    const eb = kb.get(k);
    const base = (ea ?? eb)!;
    const r = kr?.get(k);
    return {
      index: base.index,
      start: base.start,
      end: base.end,
      a: ea ? text(ea) : undefined,
      b: eb ? text(eb) : undefined,
      ...(r ? { ref: text(r) } : {}),
      same: !!ea && !!eb && text(ea) === text(eb),
      ...(!ea ? { missing: "a" as const } : !eb ? { missing: "b" as const } : {}),
    };
  });
}

export function compareStats(rows: CompareRow[]): CompareStats {
  const onlyA = rows.filter((r) => r.missing === "b").length;
  const onlyB = rows.filter((r) => r.missing === "a").length;
  const identical = rows.filter((r) => r.same).length;
  return { total: rows.length, identical, onlyA, onlyB, different: rows.length - identical - onlyA - onlyB };
}

export interface Seg {
  text: string;
  changed: boolean;
}

const tokens = (s: string) => s.split(/(\s+)/).filter((t) => t !== "");

/** Różnice na poziomie słów (LCS): zwraca segmenty dla A i B, zmienione oznaczone `changed`. */
export function wordDiff(a: string, b: string): { a: Seg[]; b: Seg[] } {
  const x = tokens(a);
  const y = tokens(b);
  const n = x.length;
  const m = y.length;
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const sa: Seg[] = [];
  const sb: Seg[] = [];
  const push = (arr: Seg[], t: string, changed: boolean) => {
    const last = arr[arr.length - 1];
    if (last && last.changed === changed) last.text += t;
    else arr.push({ text: t, changed });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push(sa, x[i]!, false);
      push(sb, y[j]!, false);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push(sa, x[i++]!, true);
    else push(sb, y[j++]!, true);
  }
  while (i < n) push(sa, x[i++]!, true);
  while (j < m) push(sb, y[j++]!, true);
  return { a: sa, b: sb };
}
