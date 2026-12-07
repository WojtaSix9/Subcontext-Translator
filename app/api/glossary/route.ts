import { NextResponse } from "next/server";
import { createProvider, ProviderError } from "@/lib/llm";
import { clientKey, createRateLimiter } from "@/lib/server/rateLimit";
import { GlossaryRequestSchema } from "@/lib/llm/schemas";

// Glosariusz to jedno większe wywołanie. Vercel Hobby: maksimum 300 s (sprawdzone w dokumentacji).
export const maxDuration = 300;

// Publiczny adres: ochrona przed zalewaniem trasy (per instancja, best effort).
const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

export async function POST(req: Request) {
  const wait = limiter.check(clientKey(req));
  if (wait > 0) {
    return NextResponse.json(
      { error: "Zbyt wiele żądań, spróbuj za chwilę.", kind: "rate-limit", retryAfterMs: wait },
      { status: 429, headers: { "Retry-After": String(Math.ceil(wait / 1000)) } },
    );
  }
  const apiKey = req.headers.get("x-gemini-key")?.trim();
  if (!apiKey) return NextResponse.json({ error: "Podaj klucz API Gemini.", kind: "other" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Nieprawidłowy JSON." }, { status: 400 });
  }
  const parsed = GlossaryRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Nieprawidłowe żądanie.", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const result = await createProvider(apiKey).extractGlossary(parsed.data);
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof ProviderError) {
      console.error(`[glossary] ${e.kind} status=${e.status ?? "-"}`);
      const status =
        e.kind === "rate-limit" || e.kind === "quota-exhausted" ? 429 : e.kind === "overloaded" ? 503 : e.kind === "timeout" ? 504 : 502;
      const headers: Record<string, string> = {};
      if (e.retryAfterMs && e.kind !== "quota-exhausted") headers["Retry-After"] = String(Math.ceil(e.retryAfterMs / 1000));
      return NextResponse.json({ error: e.message, kind: e.kind, retryAfterMs: e.retryAfterMs }, { status, headers });
    }
    console.error("[glossary] unexpected error");
    return NextResponse.json({ error: "Błąd serwera." }, { status: 500 });
  }
}
