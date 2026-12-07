import { z } from "zod";

export const TranslatedEntrySchema = z.object({ id: z.number().int(), text: z.string() });
export const TranslateResponseSchema = z.object({ entries: z.array(TranslatedEntrySchema) });
export type TranslateResponse = z.infer<typeof TranslateResponseSchema>;

/** Glosariusz i streszczenia (przebieg 0). */
export const GlossarySchema = z.object({
  series_summary: z.string(),
  characters: z.array(z.object({ name: z.string(), notes: z.string(), address_forms: z.string() })),
  terms: z.array(z.object({ source: z.string(), target: z.string(), note: z.string() })),
  episode_summaries: z.array(z.object({ episode: z.string(), summary: z.string() })),
});
export type Glossary = z.infer<typeof GlossarySchema>;

/** JSON Schema przekazywany modelowi (`responseJsonSchema`), wyprowadzony z zoda. */
export function toResponseJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

// --- Żądania API (walidacja po stronie serwera) ---

// Musi być >= DEFAULT_BUDGET.maxEntries (pilnuje tego tests/optimize.test.ts).
export const MAX_ENTRIES_PER_BATCH = 300;
export const MAX_ENTRY_CHARS = 1000;

const contextEntry = z.object({
  id: z.number().int(),
  source: z.string().max(MAX_ENTRY_CHARS),
  translation: z.string().max(MAX_ENTRY_CHARS).optional(),
});

export const SeriesContextSchema = z.object({
  title: z.string().max(200).optional(),
  tone: z.string().max(1000).optional(),
  defaultAddressForm: z.string().max(100).optional(),
  notes: z.string().max(2000).optional(),
  seriesSummary: z.string().max(3000).optional(),
  previousEpisodeSummary: z.string().max(3000).optional(),
  characters: GlossarySchema.shape.characters.max(100).optional(),
  terms: GlossarySchema.shape.terms.max(500).optional(),
});
export type SeriesContext = z.infer<typeof SeriesContextSchema>;

export const TranslateRequestSchema = z.object({
  targetLanguage: z.string().min(2).max(40).default("Polish"),
  entries: z
    .array(z.object({ id: z.number().int(), text: z.string().max(MAX_ENTRY_CHARS) }))
    .min(1)
    .max(MAX_ENTRIES_PER_BATCH),
  before: z.array(contextEntry).max(10).default([]),
  after: z.array(contextEntry.pick({ id: true, source: true })).max(10).default([]),
  context: SeriesContextSchema.default({}),
  retryHint: z.string().max(500).optional(),
});
export type TranslateRequest = z.infer<typeof TranslateRequestSchema>;

export const MAX_EPISODES = 24;
export const MAX_EPISODE_CHARS = 400_000;

export const GlossaryRequestSchema = z.object({
  targetLanguage: z.string().min(2).max(40).default("Polish"),
  context: SeriesContextSchema.pick({ title: true, tone: true, defaultAddressForm: true, notes: true }).default({}),
  episodes: z
    .array(z.object({ episode: z.string().min(1).max(200), text: z.string().min(1).max(MAX_EPISODE_CHARS) }))
    .min(1)
    .max(MAX_EPISODES),
});
export type GlossaryRequest = z.infer<typeof GlossaryRequestSchema>;
