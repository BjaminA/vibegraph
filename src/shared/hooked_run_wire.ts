// The hooked run's wire shapes (src/server/hooked_run.ts), webview-safe.

/** `waiting` (2026-10-16): Claude ended a turn and the session waits for the
 *  person — a reply continues it, Finish collects the evidence. */
export type HookedRunStatus = "running" | "waiting" | "collecting" | "awaiting-review" | "accepted" | "rejected" | "failed";

/** `you`: the person's message; `question`: a line Claude wrote as `QUESTION: …`;
 *  `thinking`: Claude's thinking, where the CLI sends it; `vg`: VibeGraph's own
 *  step (src/server/hooked_stream.ts). Every field after `text` is optional. */
export interface HookedRunEvent {
  at: string;
  kind: "tool" | "text" | "blocked" | "error" | "you" | "question" | "thinking" | "vg";
  text: string;
  /** a tool call: the tool, Claude's own one-line description of it (Bash), its input, its id */
  tool?: string; description?: string; input?: string; callId?: string;
  /** an edit's size in lines */
  delta?: { plus: number; minus: number };
  /** the call's result once it arrived: ok or an error, its text (cut at 4,000), its length */
  result?: { ok: boolean; text: string; lines: number };
  /** what it points at: a file in the project, rule ids, thread entry points */
  file?: string; rules?: string[]; threads?: string[];
  /** VibeGraph's step: the snapshot, the session's start, what a message was sent, an edit's or turn's check, the gate */
  vg?: "snapshot" | "session" | "prompt" | "edit" | "stop" | "gate";
  /** an edit's or turn's check: nothing newly broken, advisory only, or blocked */
  verdict?: "pass" | "advisory" | "blocked";
}
/** `stated`: a file under .vibegraph/ — what the project states (rules, plan, architecture, skills) */
export interface HookedRunChange { file: string; status: "added" | "modified" | "deleted"; diff: string; stated?: boolean }
export interface HookedRunCheckRow { id: string; rule: string; described: string; verdict: string; reason: string; gates: boolean; offenders: string[] }

export interface HookedRun {
  version: 1;
  id: string;
  task: string;
  status: HookedRunStatus;
  model: string;
  startedAt: string;
  endedAt?: string;
  /** how the hooks reached the session: injected here, or the project's own. */
  hooks: "injected" | "project";
  events: HookedRunEvent[];
  /** across every turn of the conversation (the last turn's figures are in `result`) */
  totals?: { costUsd: number; turns: number; messages: number };
  /** the dollar cap: past it no further reply is sent (finish and review) */
  costCap?: number;
  /** Claude's own closing text — a SELF-REPORT, never evidence. */
  result?: { text: string | null; costUsd: number | null; turns: number | null; durationMs: number | null; isError: boolean };
  changes?: HookedRunChange[];
  /** the stated checks after the run, and which violations it introduced. */
  /** `rulesChanged`: stated rules the run added, removed or changed — the
   *  checks above are against the rules as they stood when it began */
  check?: { rows: HookedRunCheckRow[]; introduced: string[]; inherited: number; fixed: string[]; rulesChanged?: string[] };
  tests?: string[];
  /** `left`: what the snapshot left out (an ignored folder, files over 2 MB), so Reject leaves it as it is */
  snapshot?: { files: number; bytes: number; skipped: number; left?: string[] };
  note?: string;
  /** 2026-10-26: the Claude Code session (its transcript is under ~/.claude/projects/), its MCP servers */
  sessionId?: string;
  mcpServers?: Array<{ name: string; status: string }>;
  /** the hook log was read for this session, so its verdicts are in the events */
  hookLog?: boolean;
  /** the roadmap stage the run builds, when it was handed one */
  stage?: string;
  /** what the session was told at its start (hooked_framing.ts), as it was then */
  told?: string;
  /** the session's closing summary block, checked against what VibeGraph sees (src/server/run_summary.ts) */
  summary?: import("./run_summary_wire.ts").RunSummaryView;
}

/** A finished run, as the list of recent runs shows it. */
export interface HookedRunListing {
  id: string; task: string; status: HookedRunStatus; startedAt: string; endedAt?: string; model: string;
  files: number; introduced: number; costUsd: number | null; stage?: string;
}

/** The `hooked-run` message: the current run (null: none yet), and an error
 *  when the last request was refused. */
/** What a run will be told about the project (src/server/hooked_framing.ts) —
 *  shown before it starts, so the person sees what Claude will know. */
export interface HookedRunFacts { objective: string | null; rules: number; waiting: number; openQuestions: Array<{ id: string; text: string }>; direction: string[]; projectDirection?: number; auto?: boolean }

/** `recent`: earlier runs, newest first; `viewing`: an earlier run opened read-only */
export interface HookedRunPayload { run: HookedRun | null; error?: string; facts?: HookedRunFacts; recent?: HookedRunListing[]; viewing?: HookedRun | null }
