// The hooked run's lifecycle (hooked_run.ts has the record and the pure
// parts): snapshot → spawn ONE `claude -p` with the hooks → stream its tool
// calls to the panel → collect the evidence server-side → a person accepts
// or rejects. One run at a time; a run awaiting review must be decided
// before another starts. Dependencies come in, so server.ts only routes.

import { requestWithPromises } from "./promise_ticket.ts";
import { spawn, type ChildProcess } from "child_process";
import * as fs from "fs";
import * as path from "path";
import {
  archiveHookedRun, attachResult, compareTree, dropSnapshot, hookLogEvent, hookSettings, insertEvent, loadHookedRun, parseStreamLine,
  projectHasHooks, pushEvent, restoreTree, saveHookedRun, snapshotRoot, snapshotTree, validTask, type HookedRun,
} from "./hooked_run.ts";
import { diffEditChecks, type EditCheckRow } from "./edit_check.ts";
import { loadConstraints, type Constraint } from "./constraint_store.ts";
import { RUN_DENIED_MCP } from "./hooked_framing.ts";
import { summaryView } from "./run_summary.ts";
import type { RunGateChip, RunImpact } from "../shared/run_summary_wire.ts";

/** Stated rules the run added, removed or changed (text, check or scope). */
export function ruleChanges(before: Constraint[], after: Constraint[]): string[] {
  const key = (c: Constraint) => JSON.stringify({ text: c.text, check: (c as { check?: unknown }).check ?? null, scope: c.scope, kind: c.kind });
  const was = new Map(before.map((c) => [c.id, c]));
  const now = new Map(after.map((c) => [c.id, c]));
  return [
    ...before.filter((c) => !now.has(c.id)).map((c) => `${c.id} removed — "${c.text.slice(0, 80)}"`),
    ...after.filter((c) => !was.has(c.id)).map((c) => `${c.id} added — "${c.text.slice(0, 80)}"`),
    ...after.filter((c) => was.has(c.id) && key(was.get(c.id)!) !== key(c)).map((c) => `${c.id} changed — now "${c.text.slice(0, 80)}"`),
  ];
}

export interface HookedRunDeps {
  root: string;
  /** the resolved spawn target for the worker tier. */
  target: { cmd: string; args: string[]; label: string; provider: string; env: NodeJS.ProcessEnv };
  /** how a hook invokes the vibegraph-knowledge CLI, and the Python it pins. */
  cli: string[];
  pinEnv: Record<string, string>;
  /** this server's MCP endpoint, for the on-demand tools (brief, direction…). */
  mcpUrl: string | null;
  /** the stated checks; `constraints` = evaluate these rules instead of the ones on disk */
  checkSnapshot(constraints?: Constraint[]): EditCheckRow[];
  /** re-read what changed on disk and let derived state settle. */
  settle(): Promise<void>;
  testsFor(files: string[]): string[];
  afterRestore(files: string[]): Promise<void>;
  broadcast(run: HookedRun | null): void;
  /** the run's framing, appended to Claude Code's system prompt (hooked_framing.ts) */
  framing?(): string;
  /** the dollar cap past which no further reply is sent */
  costCap?: number;
  /** 2026-10-26: the hook log (scripts/cli/hook_log.mjs), read for this session's firings */
  hookLogPath?: string | null;
  /** what the run changed in the plan: stages unblocked, rules it left uncheckable (run_impact.ts) */
  impact?(args: { changedFiles: string[]; stage?: string; before: EditCheckRow[]; after: EditCheckRow[] }): RunImpact[];
  /** 2026-10-27: did a stage's run stay inside the stage's area (stage_area.ts) */
  stageGate?(stage: string | undefined, changedFiles: string[]): RunGateChip | null;
  /** 2026-10-27 (PLAN-M-PLANFLOW C5): a person accepted a stage's run: the stage is built; returns what to say */
  stageAccepted?(stage: string): string | null;
}

const STAGE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const mb = (b: number) => `${(b / (1024 * 1024)).toFixed(b > 10 * 1024 * 1024 ? 0 : 1)} MB`;

/** The hook log's new lines since `offset`; a log that was cut is read again from the top. */
function readHookLog(file: string, offset: number): { entries: Array<Record<string, any>>; offset: number } {
  let size = 0;
  try { size = fs.statSync(file).size; } catch { return { entries: [], offset }; }
  if (size === offset) return { entries: [], offset };
  const from = size < offset ? 0 : offset;
  let text = "";
  try { text = fs.readFileSync(file, "utf-8").slice(from); } catch { return { entries: [], offset }; }
  const entries = text.split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return { entries, offset: size };
}

// the whole conversation, waiting for the person included
const RUN_TIMEOUT_MS = 2 * 60 * 60 * 1000;
let child: ChildProcess | null = null;
let baseline: EditCheckRow[] = [];

export function currentHookedRun(root: string): HookedRun | null {
  return loadHookedRun(root);
}

export function startHookedRun(task: unknown, deps: HookedRunDeps, opts: { stage?: unknown } = {}): { ok: true } | { ok: false; error: string } {
  if (!validTask(task)) return { ok: false, error: "describe the task (1–20,000 characters)" };
  const prev = loadHookedRun(deps.root);
  if (prev && (prev.status === "running" || prev.status === "waiting" || prev.status === "collecting")) return { ok: false, error: "a run is already in progress" };
  if (prev && prev.status === "awaiting-review") return { ok: false, error: "the last run awaits your review — accept or reject it first" };
  if (deps.target.provider !== "claude") {
    return { ok: false, error: `a hooked run needs Claude Code; the worker tier routes to ${deps.target.label} (Models panel)` };
  }
  // 2026-10-26: the run before is kept for the list of recent runs
  if (prev) archiveHookedRun(deps.root, prev);
  const id = `h${Date.now().toString(36)}`;
  const snap = snapshotTree(deps.root, id);
  if (!snap.ok) return { ok: false, error: snap.error };
  const own = projectHasHooks(deps.root);
  const stage = typeof opts.stage === "string" && STAGE.test(opts.stage) ? opts.stage : undefined;
  const run: HookedRun = {
    version: 1, id, task: task.trim(), status: "running", model: deps.target.label,
    startedAt: new Date().toISOString(), hooks: own ? "project" : "injected", events: [],
    snapshot: { files: snap.files, bytes: snap.bytes, skipped: snap.skipped, ...(snap.left.length ? { left: snap.left } : {}) },
    ...(stage ? { stage } : {}),
  };
  pushEvent(run, { kind: "vg", vg: "snapshot", text: `snapshot taken: ${snap.files} files (${mb(snap.bytes)}), so Reject can put them back${snap.left.length ? `; left out: ${snap.left.slice(0, 3).join(", ")}${snap.left.length > 3 ? ", …" : ""}` : ""}` });
  baseline = deps.checkSnapshot();
  // what the session is told at its start, kept with the run (the timeline shows it)
  const told = deps.framing?.();
  if (told) run.told = told;
  run.costCap = deps.costCap ?? DEFAULT_COST_CAP;
  run.totals = { costUsd: 0, turns: 0, messages: 1 };
  // 2026-10-16 — a CONVERSATION, not a one-shot: stream-json in, so the person
  // can answer what Claude asks and the same session goes on (the chat's M27
  // shape); the framing says how the run works and which tools to reach for;
  // tools that spend tokens or start other agents are not offered.
  const args = [
    ...deps.target.args, "-p", "--output-format", "stream-json", "--input-format", "stream-json", "--verbose", "--dangerously-skip-permissions",
    ...(own ? [] : ["--settings", JSON.stringify(hookSettings(deps.root, deps.cli, deps.pinEnv))]),
    // 2026-10-26 (field use: a run started the person's own MCP servers, one
    // an `npx …@latest` download a minute long): VibeGraph's tools only, as
    // in the chat
    "--strict-mcp-config",
    ...(deps.mcpUrl ? ["--mcp-config", JSON.stringify({ mcpServers: { vibegraph: { type: "http", url: deps.mcpUrl } } })] : []),
    "--disallowedTools", RUN_DENIED_MCP.join(","),
    ...(run.told ? ["--append-system-prompt", run.told] : []),
  ];
  saveHookedRun(deps.root, run);
  deps.broadcast(run);
  let p: ChildProcess;
  try {
    p = spawn(deps.target.cmd, args, { cwd: deps.root, env: { ...deps.target.env, ...deps.pinEnv }, stdio: ["pipe", "pipe", "pipe"] });
  } catch (e: any) {
    run.status = "failed"; run.note = `could not start Claude Code: ${e?.message ?? e}`;
    dropSnapshot(deps.root, id); saveHookedRun(deps.root, run); deps.broadcast(run);
    return { ok: true };
  }
  child = p;
  let buf = "";
  let stderr = "";
  let dirty = false;
  // 2026-10-26: the hook log's firings for this session (what each message was
  // sent, each edit's verdict) join the timeline in their place by time
  let logOffset = 0;
  try { if (deps.hookLogPath) logOffset = fs.statSync(deps.hookLogPath).size; } catch { logOffset = 0; }
  const seen = new Set<string>();
  const readLog = () => {
    if (!deps.hookLogPath || !run.sessionId) return;
    const r = readHookLog(deps.hookLogPath, logOffset);
    logOffset = r.offset;
    for (const e of r.entries) {
      const key = `${e.at}|${e.event}|${e.ms}`;
      if (e.session !== run.sessionId || seen.has(key) || typeof e.at !== "string") continue;
      seen.add(key);
      const ev = hookLogEvent(e);
      if (ev) { insertEvent(run, { at: e.at, ...ev }); run.hookLog = true; dirty = true; }
    }
  };
  const flush = () => { readLog(); if (dirty) { dirty = false; saveHookedRun(deps.root, run); deps.broadcast(run); } };
  const tick = setInterval(flush, 500);
  const killer = setTimeout(() => { run.note = "stopped: the 2-hour run limit was reached"; p.kill("SIGTERM"); }, RUN_TIMEOUT_MS);
  p.stdout?.on("data", (d: Buffer) => {
    buf += d.toString("utf-8");
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const parsed = parseStreamLine(line);
      if (parsed.init) {
        if (parsed.init.sessionId) run.sessionId = parsed.init.sessionId;
        run.mcpServers = parsed.init.mcpServers;
        const servers = parsed.init.mcpServers.map((s) => `${s.name} (${s.status})`).join(", ");
        pushEvent(run, { kind: "vg", vg: "session", text: `Claude Code started${parsed.init.model ? ` (${parsed.init.model})` : ""}; MCP servers: ${servers || "none"}` });
        dirty = true;
      }
      for (const e of parsed.events) {
        // a file the session names, as the project sees it (a link in the timeline); one outside it is not linked
        if (!e.file) { pushEvent(run, e); continue; }
        const rel = path.relative(deps.root, path.resolve(deps.root, e.file));
        const { file: _drop, ...rest } = e;
        pushEvent(run, rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? { ...e, file: rel.split(path.sep).join("/") } : rest);
      }
      for (const r of parsed.results) if (attachResult(run, r)) dirty = true;
      if (parsed.result) {
        // a turn ended: the session waits for the person (reply, or finish)
        run.result = parsed.result;
        run.totals!.costUsd += parsed.result.costUsd ?? 0;
        run.totals!.turns += parsed.result.turns ?? 0;
        if (run.status === "running") run.status = "waiting";
      }
      if (parsed.events.length || parsed.result) dirty = true;
    }
  });
  p.stderr?.on("data", (d: Buffer) => { stderr = (stderr + d.toString("utf-8")).slice(-4000); });
  p.stdin?.on("error", () => { /* the child closed first: close() reports it */ });
  p.on("error", (e) => { pushEvent(run, { kind: "error", text: `Claude Code: ${e.message}` }); dirty = true; });
  p.on("close", (code) => {
    clearInterval(tick); clearTimeout(killer);
    readLog(); // the stop hook's last firing
    child = null; live = null;
    if (code && !run.result) pushEvent(run, { kind: "error", text: `Claude Code exited ${code}${stderr.trim() ? `: ${stderr.trim().split("\n").slice(-2).join(" ")}` : ""}` });
    void collect(run, deps);
  });
  live = { run, deps, flush: () => { dirty = true; flush(); } };
  // 2026-12-19: the promises of the part the task is about go in the task
  // itself (measured: built in 10 of 16 there, 1 to 4 of 16 by any hook).
  // `run.task` stays what the person typed; the timeline says what was added.
  const asked = requestWithPromises(deps.root, run.task);
  if (asked.added) pushEvent(run, { kind: "vg", vg: "session", text: `added to the task: what the product owes its users in ${asked.added.groups.join(", ")} (${asked.added.ids.join(", ")}), chosen by the task's words` });
  send(p, asked.text);
  return { ok: true };
}

/** The live conversation: the run record and how to save it. */
let live: { run: HookedRun; deps: HookedRunDeps; flush: () => void } | null = null;
const DEFAULT_COST_CAP = Number(process.env.VG_RUN_COST_CAP ?? 10);

function send(p: ChildProcess, text: string): void {
  p.stdin?.write(JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text }] } }) + "\n");
}

/** The person answers or adds to the task: the same session goes on. */
export function replyHookedRun(text: unknown): { ok: true } | { ok: false; error: string } {
  if (!live || !child) return { ok: false, error: "no run is waiting for you" };
  const { run } = live;
  if (run.status !== "waiting") return { ok: false, error: "Claude is still working — wait for its turn to end, or stop it" };
  if (!validTask(text)) return { ok: false, error: "write a reply (1–20,000 characters)" };
  if ((run.totals?.costUsd ?? 0) >= (run.costCap ?? DEFAULT_COST_CAP)) return { ok: false, error: `the run has spent $${run.totals!.costUsd.toFixed(2)}, over its $${run.costCap} cap — finish it and review` };
  pushEvent(run, { kind: "you", text: text.trim().slice(0, 2000) });
  run.status = "running";
  run.totals!.messages += 1;
  send(child, text.trim());
  live.flush();
  return { ok: true };
}

/** The person is done talking: the session ends and the evidence is collected. */
export function finishHookedRun(): boolean {
  if (!live || !child || live.run.status !== "waiting") return false;
  child.stdin?.end();
  return true;
}

/** Stop a session mid-turn (or one waiting); what it changed so far goes to review. */
export function stopHookedRun(root: string): boolean {
  const run = loadHookedRun(root);
  if (!child || !run || (run.status !== "running" && run.status !== "waiting")) return false;
  run.note = "stopped by you — what it changed so far is below";
  if (live) live.run.note = run.note;
  saveHookedRun(root, run);
  child.kill("SIGTERM");
  return true;
}

async function collect(run: HookedRun, deps: HookedRunDeps): Promise<void> {
  run.status = "collecting";
  run.endedAt = new Date().toISOString();
  pushEvent(run, { kind: "vg", vg: "gate", text: "the session ended: collecting the evidence (the files changed, the stated rules, the tests that reach them)" });
  saveHookedRun(deps.root, run); deps.broadcast(run);
  try {
    await deps.settle();
    run.changes = compareTree(deps.root, run.id);
    // checked against the rules as they stood when the run began: a run that
    // loosened a rule must not pass by the loosened one
    const pre = fs.existsSync(path.join(snapshotRoot(deps.root, run.id), ".vibegraph", "constraints.json")) ? loadConstraints(snapshotRoot(deps.root, run.id)) : null;
    const after = deps.checkSnapshot(pre ?? undefined);
    const rulesChanged = pre ? ruleChanges(pre, loadConstraints(deps.root)) : [];
    const d = diffEditChecks(baseline, after);
    run.check = {
      rows: after.map((r) => ({ id: r.id, rule: r.rule, described: r.described, verdict: r.verdict, reason: r.reason, gates: r.gates, offenders: r.offenders ?? [] })),
      introduced: d.fresh.map((f) => `${f.row.id} · ${f.row.described}${f.added.length ? ` (${f.added.slice(0, 4).join(", ")})` : ""}`),
      inherited: d.inherited,
      fixed: d.fixed.map((f) => f.id),
      ...(rulesChanged.length ? { rulesChanged } : {}),
    };
    run.tests = deps.testsFor(run.changes.filter((c) => c.status !== "deleted").map((c) => c.file));
    // 2026-10-26: the session's summary block beside what VibeGraph saw, and what the run changed in the plan
    run.summary = summaryView(run.result?.text, run.changes, run.check);
    try {
      run.summary.impact = deps.impact?.({ changedFiles: run.changes.map((c) => c.file), stage: run.stage, before: baseline, after }) ?? [];
    } catch { run.summary.impact = []; }
    try {
      const area = deps.stageGate?.(run.stage, run.changes.map((c) => c.file));
      if (area) run.summary.gates.unshift(area);
    } catch { /* the chip is evidence beside the rest, never a reason to lose it */ }
    const broken = run.check.introduced.length;
    pushEvent(run, {
      kind: "vg", vg: "gate", verdict: broken ? "blocked" : "pass",
      text: `ready for your review: ${run.changes.length} file${run.changes.length === 1 ? "" : "s"} changed; ${broken ? `${broken} stated rule${broken === 1 ? "" : "s"} newly violated` : "no stated rule newly broken"}; ${run.tests.length} discovered test${run.tests.length === 1 ? "" : "s"} reach the changes`,
      ...(broken ? { rules: run.check.introduced.map((t) => t.split(" ")[0]) } : {}),
    });
    run.status = run.changes.length || run.result ? "awaiting-review" : "failed";
    if (run.status === "failed") { run.note = run.note ?? "the session produced no result and changed nothing"; dropSnapshot(deps.root, run.id); archiveHookedRun(deps.root, run); }
  } catch (e: any) {
    run.status = "awaiting-review";
    run.note = `evidence could not be collected in full (${e?.message ?? e}) — the snapshot is kept, so Reject still restores`;
  }
  saveHookedRun(deps.root, run); deps.broadcast(run);
}

/** Accept keeps the changes; reject puts the snapshot back. Either way the
 *  snapshot is then dropped and the decision recorded. */
export async function decideHookedRun(accept: boolean, deps: HookedRunDeps): Promise<{ ok: true } | { ok: false; error: string }> {
  const run = loadHookedRun(deps.root);
  if (!run || run.status !== "awaiting-review") return { ok: false, error: "no run awaits review" };
  if (!accept) {
    const touched = restoreTree(deps.root, run.id, compareTree(deps.root, run.id));
    await deps.afterRestore(touched);
    run.note = `rejected — ${touched.length} file(s) restored from the snapshot`;
  } else {
    run.note = `accepted — ${run.changes?.length ?? 0} file change(s) kept`;
    // the stage it was handed is built: a person accepted its work
    const said = run.stage ? deps.stageAccepted?.(run.stage) : null;
    if (said) run.note += `; ${said}`;
  }
  run.status = accept ? "accepted" : "rejected";
  dropSnapshot(deps.root, run.id);
  saveHookedRun(deps.root, run); deps.broadcast(run);
  archiveHookedRun(deps.root, run);
  return { ok: true };
}
