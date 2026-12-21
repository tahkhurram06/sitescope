import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "packages/**/*.test.ts"],
    // Several test files each start an in-process Postgres, which is slow on a busy
    // or small machine (CI). Generous limits stop that being mistaken for a failure.
    hookTimeout: 120_000,
    testTimeout: 60_000,
  },
});
