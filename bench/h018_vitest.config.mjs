// h018 test B: the D4 oracle's own_tests config, with .tsx tests included (three
// of the sampled bound tests are .test.tsx). The repository's own vitest.config.ts
// declares runtime projects and coverage this run has no use for.
export default {
  test: {
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    watch: false,
    coverage: { enabled: false },
  },
}
