// The repository's own vitest.config.ts declares runtime projects and coverage
// this run has no use for; this is the part the node tests need.
export default {
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    watch: false,
    coverage: { enabled: false },
  },
}
