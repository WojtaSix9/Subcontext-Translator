import type { TranslateFn } from "../pipeline/repair";

/** Dzień wg czasu pacyficznego: o północy PT Google resetuje dzienne limity zapytań. */
export function pacificDay(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export type DailyUsage = { day: string; calls: Record<string, number> };

/** Dolicza jedno udane zapytanie do licznika; nowy dzień zeruje liczniki. Czysta funkcja (testowalna). */
export function addCall(u: DailyUsage | null, model: string, day: string): DailyUsage {
  const base = u && u.day === day ? u : { day, calls: {} };
  return { day, calls: { ...base.calls, [model]: (base.calls[model] ?? 0) + 1 } };
}

const STORE_KEY = "subcontext-usage";

export function readDailyUsage(day: string = pacificDay()): DailyUsage {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as DailyUsage | null;
    return raw && raw.day === day && raw.calls ? raw : { day, calls: {} };
  } catch {
    return { day, calls: {} };
  }
}

function writeDailyUsage(u: DailyUsage) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(u));
  } catch {
    /* brak localStorage: licznik jest tylko informacją */
  }
}

/**
 * Owija tłumaczenie: po każdej udanej odpowiedzi zgłasza model, który faktycznie odpowiedział,
 * i dolicza dzienny licznik tej przeglądarki. Nie wpływa na wynik ani błędy.
 */
export function withUsage(translate: TranslateFn, onModel: (model: string, today: DailyUsage) => void): TranslateFn {
  return async (req) => {
    const res = await translate(req);
    const today = addCall(readDailyUsage(), res.model, pacificDay());
    writeDailyUsage(today);
    onModel(res.model, today);
    return res;
  };
}
