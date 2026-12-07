import { NextResponse } from "next/server";

/** Publiczna informacja, jakiego modelu używa serwer. Bez klucza i bez wywołania Google. */
export function GET() {
  const model = process.env.GEMINI_MODEL?.trim() || null;
  const fallbackModel = process.env.GEMINI_MODEL_FALLBACK?.trim() || null;
  return NextResponse.json({ model, fallbackModel }, { headers: { "Cache-Control": "no-store" } });
}
