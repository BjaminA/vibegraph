import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // coverage's include is not the test include
    coverage: { include: ["build/**"] },
    include: ["src/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "legacy/**"],
  },
});
