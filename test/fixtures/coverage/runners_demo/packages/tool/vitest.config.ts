import { defineConfig } from "vitest/config";

// the include depends on the mode: decided at run time
export default defineConfig(({ mode }) => ({
  test: { include: [mode === "ci" ? "**/*.test.ts" : "src/**/*.test.ts"] },
}));
