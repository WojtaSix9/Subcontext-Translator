import type { Glossary } from "../llm/schemas";
import type { EpisodeResult } from "../pipeline/episode";
import type { LoadedEpisode } from "./files";
import type { GlossaryDraft, GlossaryMode } from "./session";

/** Zapis postępu w przeglądarce (IndexedDB). Klucz API NIGDY nie trafia do zapisu. */
export const SESSION_VERSION = 1;

export interface SavedContext {
  title: string;
  tone: string;
  addressForm: string;
  notes: string;
  keepProperNames: boolean;
}

export interface SavedSession {
  version: number;
  savedAt: number;
  episodes: LoadedEpisode[];
  context: SavedContext;
  mode: GlossaryMode;
  manualText: string;
  concurrency: number;
  autoWrap: boolean;
  glossary: Glossary | null;
  draft: GlossaryDraft | null;
  results: [string, EpisodeResult][];
}

export interface SessionInput extends Omit<SavedSession, "version" | "savedAt" | "results"> {
  results: Map<string, EpisodeResult>;
  now?: number;
}

export function toSaved(i: SessionInput): SavedSession {
  return { ...i, version: SESSION_VERSION, savedAt: i.now ?? Date.now(), results: [...i.results] };
}

/** Sprawdza kształt zapisu; zwraca null dla uszkodzonego lub z innej wersji. */
export function fromSaved(raw: unknown): (Omit<SavedSession, "results"> & { results: Map<string, EpisodeResult> }) | null {
  const s = raw as Partial<SavedSession> | null;
  if (!s || s.version !== SESSION_VERSION || !Array.isArray(s.episodes) || !Array.isArray(s.results) || !s.context) return null;
  if (s.episodes.length === 0) return null;
  return { ...(s as SavedSession), results: new Map(s.results) };
}

export interface SessionSummary {
  savedAt: number;
  episodes: number;
  entries: number;
  doneEntries: number;
}

export function summarizeSaved(s: NonNullable<ReturnType<typeof fromSaved>>): SessionSummary {
  const usable = s.episodes.filter((e) => !e.error);
  let done = 0;
  for (const e of usable) {
    const r = s.results.get(e.id);
    if (r) done += r.entries.filter((x) => x.status === "ok" || x.status === "untranslated").length;
  }
  return { savedAt: s.savedAt, episodes: usable.length, entries: usable.reduce((n, e) => n + e.entries.length, 0), doneEntries: done };
}

const DB = "subcontext";
const STORE = "session";
const KEY = "current";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB niedostępne"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (st: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Zapis jest dodatkiem: błąd (np. tryb prywatny, pełny dysk) nie może psuć tłumaczenia. */
export async function saveSession(s: SavedSession): Promise<boolean> {
  try {
    await tx("readwrite", (st) => st.put(s, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadSession(): Promise<ReturnType<typeof fromSaved>> {
  try {
    return fromSaved(await tx("readonly", (st) => st.get(KEY)));
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  try {
    await tx("readwrite", (st) => st.delete(KEY));
  } catch {
    /* brak zapisu do usunięcia */
  }
}
