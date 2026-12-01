// A hooked run's closing summary as the panel shows it (src/server/run_summary.ts):
// each claim from the session's fenced `vg-run-summary` block beside what
// VibeGraph saw for itself. `verified`: VibeGraph checked it; `claimed`: only
// the session says so; `contradicted`: VibeGraph saw otherwise, both said.

export type ClaimSource = "verified" | "claimed" | "contradicted";

export interface RunFileChip { path: string; change: "new" | "edited" | "deleted"; plus: number; minus: number; source: ClaimSource; note?: string }
export interface RunGateChip { name: string; command?: string; result: string; ok: boolean | null; source: ClaimSource; note?: string }
export interface RunChoice { text: string; why?: string }
export interface RunNotDone { text: string; stage?: string }

/** A check VibeGraph found for a rule the run left uncheckable, dry-run passing. */
export interface CheckCandidate { check: Record<string, unknown>; described: string }
export interface RunImpact {
  kind: "unblocks" | "rule-uncheckable";
  text: string;
  /** stage ids it unblocks; the rule (`plan:p1`, `c12`) whose check no longer reads */
  stages?: string[]; rule?: string;
  candidates?: CheckCandidate[];
}

export interface RunSummaryView {
  /** the session wrote a block VibeGraph could read; `error` says why not */
  parsed: boolean;
  error?: string;
  files: RunFileChip[];
  gates: RunGateChip[];
  choices: RunChoice[];
  notDone: RunNotDone[];
  impact: RunImpact[];
}
