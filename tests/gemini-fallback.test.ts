import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { GeminiProvider, toProviderError } from "../lib/llm/gemini";

const req = {
  targetLanguage: "Polish",
  entries: [{ id: 0, text: "Hi" }],
  before: [],
  after: [],
  context: {},
};
const okResponse = {
  text: JSON.stringify({ entries: [{ id: 0, text: "Cześć" }] }),
  usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2 },
};

function providerWith(generate: (args: { model: string }) => Promise<unknown>, fallback?: string) {
  const p = new GeminiProvider({ apiKey: "k", model: "primary", fallbackModel: fallback });
  (p as unknown as { ai: unknown }).ai = { models: { generateContent: generate } };
  return p;
}

describe("GeminiProvider fallback", () => {
  it.each([404])("status %i na głównym modelu -> model zapasowy + komunikat", async (status) => {
    const gen = vi.fn(async ({ model }: { model: string }) => {
      if (model === "primary") throw new ApiError({ message: "boom", status });
      return okResponse;
    });
    const res = await providerWith(gen, "backup").translateBatch(req);
    expect(res.model).toBe("backup");
    expect(res.notice).toMatch(/primary.*backup/);
    expect(res.entries).toEqual([{ id: 0, text: "Cześć" }]);
    expect(gen).toHaveBeenCalledTimes(2);
  });

  it("429 nie przełącza modelu (limit jest per projekt), błąd niesie Retry-After", async () => {
    const gen = vi.fn(async () => {
      throw new ApiError({ message: '{"retryDelay": "12s"}', status: 429 });
    });
    await expect(providerWith(gen, "backup").translateBatch(req)).rejects.toMatchObject({
      kind: "rate-limit",
      retryAfterMs: 12000,
    });
    expect(gen).toHaveBeenCalledTimes(1);
  });

  it("brak modelu zapasowego: błąd leci dalej", async () => {
    const gen = vi.fn(async () => {
      throw new ApiError({ message: "x", status: 503 });
    });
    await expect(providerWith(gen).translateBatch(req)).rejects.toMatchObject({ kind: "overloaded" });
  });

  it("JSON niezgodny ze schematem -> bad-response", async () => {
    const gen = async () => ({ text: '{"entries":[{"id":"x"}]}' });
    await expect(providerWith(gen).translateBatch(req)).rejects.toMatchObject({ kind: "bad-response" });
  });

  it("toProviderError rozpoznaje timeout", () => {
    expect(toProviderError(new Error("request timed out")).kind).toBe("timeout");
  });

  const dailyMsg = JSON.stringify({
    error: {
      code: 429,
      message: "Quota exceeded ... Please retry in 21h46m21.6s.",
      details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }, { retryDelay: "78381s" }],
    },
  });

  it("dzienny limit 429 -> quota-exhausted (nieretryowalny), czytelny komunikat", () => {
    const e = toProviderError(new ApiError({ message: dailyMsg, status: 429 }));
    expect(e.kind).toBe("quota-exhausted");
    expect(e.message).toMatch(/dzienny limit/i);
  });

  it("bardzo długie zalecane czekanie też oznacza wyczerpany limit", () => {
    const e = toProviderError(new ApiError({ message: '{"retryDelay": "600s"}', status: 429 }));
    expect(e.kind).toBe("quota-exhausted");
    expect(toProviderError(new ApiError({ message: '{"retryDelay": "30s"}', status: 429 })).kind).toBe("rate-limit");
  });

  it("limit dzienny na głównym modelu -> model zapasowy (limit jest per model)", async () => {
    const gen = vi.fn(async ({ model }: { model: string }) => {
      if (model === "primary") throw new ApiError({ message: dailyMsg, status: 429 });
      return okResponse;
    });
    const res = await providerWith(gen, "backup").translateBatch(req);
    expect(res.model).toBe("backup");
  });

  it("gdy zawiodą oba modele, błąd zawiera informację o obu", async () => {
    const gen = async ({ model }: { model: string }) => {
      throw new ApiError({ message: dailyMsg, status: 429 });
    };
    await expect(providerWith(gen, "backup").translateBatch(req)).rejects.toMatchObject({
      kind: "quota-exhausted",
      message: expect.stringContaining("[model główny primary: quota-exhausted]"),
    });
  });

  it("503 na głównym modelu NIE zużywa modelu zapasowego (ponawia klient)", async () => {
    const gen = vi.fn(async () => {
      throw new ApiError({ message: "high demand", status: 503 });
    });
    await expect(providerWith(gen, "backup").translateBatch(req)).rejects.toMatchObject({ kind: "overloaded" });
    expect(gen).toHaveBeenCalledTimes(1);
  });
});
