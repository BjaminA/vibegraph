// WHAT VIBEGRAPH READ OF A FILE (2026-11-04, the verdict contract, Phase 1:
// bench/hypotheses/h002-coverage-facts.md). One answer for the coverage ledger
// (coverage.ts), the check facts (quality/facts.ts) and the evaluator's gate
// (check_coverage.ts), which each computed it on their own.
//
// Import-free on purpose: the grammar's type closure reads it.

export type ReadStatus = "parsed" | "partial" | "parse-error" | "not-parsed";

export interface UnreadFile { file: string; why: string; language: string | null }

interface IrLike { language?: string; degraded?: { dropped?: number } | string | boolean | null }

/** What was read of one file: a parse failure, no IR, an IR the parser cut
 *  short (`degraded`), or the whole file. */
export function readStatus(path: string, files: Record<string, unknown>, parseErrors?: Record<string, unknown> | null): ReadStatus {
  if (parseErrors?.[path]) return "parse-error";
  const ir = files[path] as IrLike | undefined;
  if (!ir) return "not-parsed";
  return ir.degraded ? "partial" : "parsed";
}

/** Every file not fully read: the IR's own `degraded`, and the parse failures
 *  the caller has. A file the walk left out by its own rule is not here: it is
 *  outside the analysed project by decision (the coverage ledger names it). */
export function unreadFiles(files: Record<string, unknown>, parseErrors?: Record<string, unknown> | null): UnreadFile[] {
  const out: UnreadFile[] = [];
  for (const [file, raw] of Object.entries(files)) {
    // the IR's own mark, whatever the parse errors say (as the gate read it first)
    const d = (raw as IrLike).degraded;
    if (!d) continue;
    const dropped = typeof d === "object" && d && d.dropped ? `${d.dropped} construct(s) dropped` : "part of it dropped";
    out.push({ file, why: `partly read, ${dropped}`, language: (raw as IrLike).language ?? null });
  }
  for (const file of Object.keys(parseErrors ?? {})) {
    if (!(file in files)) out.push({ file, why: "could not be parsed", language: null });
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

/** What the check facts say about coverage. Absent on the facts = not known. */
export interface FileCoverage {
  /** every file not fully read */
  unread: readonly UnreadFile[];
  /** whether outright parse failures were known to the builder (the CLI's
   *  loader has them; a builder with the IR alone sees only `degraded`) */
  parseErrorsKnown: boolean;
}

export function fileCoverage(files: Record<string, unknown>, parseErrors?: Record<string, unknown> | null): FileCoverage {
  return { unread: unreadFiles(files, parseErrors), parseErrorsKnown: parseErrors != null };
}
