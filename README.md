# subcontext

Context-aware subtitle translator. Upload a whole season of SRT files, add series context and your own term list, and get Polish subtitles with original timecodes intact. Built with Next.js and the Gemini API, deployed on Vercel.

Live: https://subcontext.vercel.app

## How it works

1. **Upload** one or more `.srt` files. Episode order is detected from file names and can be changed. Add series title, tone, address form (ty / Pan) and notes.
2. **Own terms (optional).** Write terms and characters that must always be translated the same way (`Raven = Kruk | note`, `Alfie: description`). There is no automatic glossary pass: it cost an extra request over the whole season and was not worth it.
3. **Translate.** Episodes run in parallel with your own terms, batches inside an episode run in sequence with a rolling window of neighbouring lines. Each batch is validated (ids, order, empty lines, formatting tags) and repaired by retrying, splitting, and finally leaving the original line.
4. **Download** `<name>.pl.srt` files (UTF-8) or a ZIP, with a side-by-side preview and a list of warnings.

Optional **automatic line breaking** (off by default): only entries with a line over 42 characters or more than two lines are re-wrapped (split into two balanced lines, preferably after punctuation; dialogue lines and `<i>` tags are handled safely). The preview shows what changed and what the model originally returned.

The model only ever sees `id` and text. Entry numbers and timecodes are taken from the original file, so they cannot drift.

## Your Gemini API key

The key is entered in the page, kept only in the memory of the browser tab, and sent with each request in the `x-gemini-key` header. The server never stores or logs it. Without a key, translation does not start. Serve the app over HTTPS only.

## Compare tab

The "Porównanie" tab compares two `.srt` files (for example a translation without context and with context) side by side, optionally with the English original as a third column. Entries are matched by timecode; entries without a counterpart are shown separately instead of being guessed. Optional checkboxes: only differences, word-level highlighting. Everything runs in the browser, nothing is uploaded.

## Model and usage info

The page shows which model the server uses (`GET /api/model`, from the environment variables) and which model actually answered in the current session. A per-day counter of successful requests is kept in the browser (day in Pacific time, when Google resets daily limits). Google does not expose the remaining quota through the API, so check the real limits in Google AI Studio (Rate limit tab).

## Saved progress

Progress (your subtitle files, settings, own terms and translated entries) is saved after every batch in this browser's IndexedDB, so you can close the tab and resume later: paste the key again and continue only what is unfinished. Nothing is sent to the server for this, and the API key is never saved. The "Delete saved progress" button on the resume banner clears it.

## Run locally

```bash
npm install
cp .env.example .env.local   # then set the model IDs
npm run dev                  # http://localhost:3000
```

Other scripts: `npm test`, `npm run typecheck`, `npm run build`, `npm run eval`.

## Environment variables

| Variable | Meaning |
| --- | --- |
| `GEMINI_MODEL` | Primary model ID. Use a stable, pinned ID (no `-latest`, no preview). |
| `GEMINI_MODEL_FALLBACK` | Optional. Used when the primary model is overloaded, times out, is unavailable, or its quota is exhausted. |

Model IDs are read only from these variables. The API key is not an environment variable of the app.

## Changing the model

Set `GEMINI_MODEL` (and optionally `GEMINI_MODEL_FALLBACK`), then run `npm run eval`. Model-specific settings (thinking level, output limit, timeout) live in one place, `lib/llm/config.ts`. The Gemini SDK is used only in `lib/llm/gemini.ts`; to use another provider, implement `TranslateProvider` (`lib/llm/provider.ts`).

## `npm run eval`

Runs a ~100-entry fixture through the real model and reports structural regressions: entry count, ids and timecodes, preserved tags, line-length distribution, own-term usage, time, requests and retries. Run it after every `GEMINI_MODEL` change. For this development tool only, put `GEMINI_API_KEY` in `.env.local`. The translation is written to `eval-output.srt` (git-ignored) for you to judge quality yourself.

## Limits and costs

- A season of ~10 episodes needs roughly 40 requests with the default batch budget (about 4 per 770-entry episode). The UI shows an estimate before you start.
- **Free-tier Gemini keys have low daily request limits, differ per model, and Google may use free-tier content to improve its products.** For private or sensitive files use a paid key. When a daily limit is hit, the app stops with a clear message instead of retrying.
- Hosting: Vercel Hobby functions run up to 300 s and accept 4.5 MB request bodies (per Vercel documentation); the API routes set `maxDuration` accordingly and each call carries only one small batch.

## Legal

This tool is meant for translating subtitle files you have the right to use. The fixtures in `tests/fixtures` are original, made-up texts; real subtitles are never committed to this repository.

## License

See `LICENSE`.
