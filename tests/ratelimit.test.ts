import { describe, expect, it } from "vitest";
import { clientKey, createRateLimiter } from "../lib/server/rateLimit";

describe("rate limiter", () => {
  it("przepuszcza do limitu, potem zwraca czas oczekiwania, a po oknie znów przepuszcza", () => {
    let t = 0;
    const rl = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
    expect(rl.check("a")).toBe(0);
    t = 100;
    expect(rl.check("a")).toBe(0);
    t = 200;
    expect(rl.check("a")).toBe(800);
    expect(rl.check("b")).toBe(0);
    t = 1001;
    expect(rl.check("a")).toBe(0);
  });
  it("klucz klienta z x-forwarded-for", () => {
    expect(clientKey(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } }))).toBe("1.2.3.4");
    expect(clientKey(new Request("http://x"))).toBe("unknown");
  });
});
