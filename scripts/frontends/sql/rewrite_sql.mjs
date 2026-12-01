#!/usr/bin/env node
// The SQL edit floor (2026-11-01, M-SQL.7): the span-splice pipeline
// (../span_rewriter.mjs) with the SQL builder, so the parser and the rewriter
// mint ids from one code path, and the shared confinement check.
//
//   * No formatter: a SQL formatter rewrites a person's layout everywhere, so
//     the verified splice is written as it is ({"formatted": false}), the
//     shfmt-missing precedent.
//   * A partly-read file stays editable. A real .sql file often holds what
//     the grammar cannot read (a plpgsql body, a dialect's clause), so an edit
//     is refused only when it ADDS to the file's own count of ERROR and
//     MISSING nodes before the edit, never because the file already had some.
import { readFileSync } from "node:fs";
import { buildFromSource, parseErrorCount } from "./parse_sql.mjs";
import { runSpanRewriter } from "../span_rewriter.mjs";

/** `baseline`: the edited file's error count before the edit. */
export function sqlRewriter(baseline) {
  return {
    script: "rewrite_sql.mjs",
    build: (source) => buildFromSource(source),
    hasErrors: async (source) => (await parseErrorCount(source)) > baseline,
    async *formatCandidates() {},
  };
}

if (process.argv[1] && process.argv[1].split(/[\\/]/).pop() === "rewrite_sql.mjs") {
  const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
  let baseline = 0;
  try { baseline = await parseErrorCount(readFileSync(file, "utf-8")); } catch { /* the core reports a missing file */ }
  await runSpanRewriter(sqlRewriter(baseline));
}
