import { defineConfig } from "vitest/config";
import path from "node:path";

// Testy na żywo: wywołują prawdziwy model. Uruchamiane ręcznie: npm run test:live
// Zmienne bierzemy z .env.local (jeśli istnieje), nie z repo.
try {
  process.loadEnvFile(".env.local");
} catch {
  /* brak pliku: zmienne mogą pochodzić ze środowiska */
}

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    environment: "node",
    include: ["tests/live/**/*.live.ts"],
    testTimeout: 180_000,
  },
});
