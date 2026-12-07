import type { TranslateBatchResult, Usage } from "../llm/provider";
import { ProviderError } from "../llm/errors";
import type { SeriesContext } from "../llm/schemas";
import { errorsToHint, validateBatch, type SentEntry } from "../validate/batch";
import { withBackoff, type BackoffOptions } from "./backoff";

export type TranslateFn = (req: {
  targetLanguage: string;
  entries: SentEntry[];
  before: { id: number; source: string; translation?: string }[];
  after: { id: number; source: string }[];
  context: SeriesContext;
  retryHint?: string;
}) => Promise<TranslateBatchResult>;

export interface RepairParams {
  targetLanguage: string;
  entries: SentEntry[];
  before: { id: number; source: string; translation?: string }[];
  after: { id: number; source: string }[];
  context: SeriesContext;
}

export interface RepairedEntry {
  id: number;
  text: string;
  status: "ok" | "untranslated";
  /** Dla `untranslated`: powód (do UI). */
  reason?: string;
}

export interface RepairStats {
  calls: number;
  validationRetries: number;
  splits: number;
  backoffWaits: number;
  usage: Usage;
  notices: string[];
}

export interface RepairOptions {
  /** Ponowienia paczki po twardym błędzie walidacji (spec: 2). */
  maxValidationRetries: number;
  backoff: Partial<BackoffOptions>;
  contextBefore: number;
  contextAfter: number;
}

export const DEFAULT_REPAIR: RepairOptions = {
  maxValidationRetries: 2,
  backoff: {},
  contextBefore: 5,
  contextAfter: 3,
};

export function isTransient(e: unknown) {
  if (e instanceof ProviderError) {
    const retryable = e.kind === "rate-limit" || e.kind === "overloaded" || e.kind === "timeout";
    return { retryable, retryAfterMs: e.retryAfterMs };
  }
  return { retryable: false };
}

/**
 * Tłumaczy paczkę z naprawą wg specyfikacji (sekcja 7):
 * 1) ponów (max 2) z krótką informacją o błędzie,
 * 2) podziel na pół i powtórz,
 * 3) oznacz wpis jako nieprzetłumaczony i wstaw oryginał.
 * Błędy transportu (429/503/timeout) obsługuje backoff, niezależnie od walidacji.
 */
export async function translateWithRepair(
  translate: TranslateFn,
  params: RepairParams,
  options: Partial<RepairOptions> = {},
): Promise<{ entries: RepairedEntry[]; stats: RepairStats }> {
  const opts = { ...DEFAULT_REPAIR, ...options };
  const stats: RepairStats = { calls: 0, validationRetries: 0, splits: 0, backoffWaits: 0, usage: {}, notices: [] };

  const addUsage = (u: Usage) => {
    stats.usage = {
      inputTokens: (stats.usage.inputTokens ?? 0) + (u.inputTokens ?? 0),
      outputTokens: (stats.usage.outputTokens ?? 0) + (u.outputTokens ?? 0),
      thoughtTokens: (stats.usage.thoughtTokens ?? 0) + (u.thoughtTokens ?? 0),
    };
  };

  async function attempt(p: RepairParams, hint?: string) {
    const res = await withBackoff(
      () => {
        stats.calls++;
        return translate({ ...p, retryHint: hint });
      },
      isTransient,
      opts.backoff,
      () => stats.backoffWaits++,
    );
    addUsage(res.usage);
    if (res.notice && !stats.notices.includes(res.notice)) stats.notices.push(res.notice);
    return res;
  }

  async function run(p: RepairParams): Promise<RepairedEntry[]> {
    let hint: string | undefined;
    let lastErrors: string[] = [];
    for (let i = 0; i <= opts.maxValidationRetries; i++) {
      if (i > 0) stats.validationRetries++;
      try {
        const res = await attempt(p, hint);
        const v = validateBatch(p.entries, res.entries);
        if (v.ok) return res.entries.map((e) => ({ id: e.id, text: e.text, status: "ok" as const }));
        lastErrors = v.errors;
        hint = errorsToHint(v.errors);
      } catch (e) {
        // Niepoprawny JSON/schemat to też "twardy błąd" paczki; błędy transportu lecą wyżej.
        if (e instanceof ProviderError && e.kind === "bad-response") {
          lastErrors = [e.message];
          hint = "Return valid JSON matching the schema, one entry per input id.";
        } else throw e;
      }
    }

    if (p.entries.length === 1) {
      const only = p.entries[0]!;
      return [{ id: only.id, text: only.text, status: "untranslated", reason: lastErrors.join(" ") }];
    }

    stats.splits++;
    const mid = Math.ceil(p.entries.length / 2);
    const leftEntries = p.entries.slice(0, mid);
    const rightEntries = p.entries.slice(mid);

    const left = await run({
      ...p,
      entries: leftEntries,
      after: [...rightEntries.map((e) => ({ id: e.id, source: e.text })), ...p.after].slice(0, opts.contextAfter),
    });
    const leftAsContext = left.map((r, i) => ({
      id: r.id,
      source: leftEntries[i]!.text,
      translation: r.status === "ok" ? r.text : undefined,
    }));
    const right = await run({
      ...p,
      entries: rightEntries,
      before: [...p.before, ...leftAsContext].slice(-opts.contextBefore),
    });
    return [...left, ...right];
  }

  const entries = await run(params);
  return { entries, stats };
}
