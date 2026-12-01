// THE HOOKED RUN (2026-09-29, Ben: "modify the agent manager / orchestrator
// to use the native Claude with hooks as we proved this is the best way —
// do not delete, reroute the front end").
//
// h2h4 measured it: one plain `claude -p` session with the VibeGraph hooks
// kept every stated rule (7/7 + 7/7) at 163 s / $1.19, where the
// orchestrated run took 2,346 s / $12.08 on the same tree. So the Agent
// Manager's default is now exactly that session, launched from the GUI:
//
//   - the hooks ride `--settings` (inline JSON), so nothing is written into
//     the project's .claude/ — and when the project already installed them
//     (`init --hooks`), they are not added twice;
//   - Claude edits natively (the proven posture: no chokepoint-only tools),
//     and the hooks re-check every stated rule after each edit and block on
//     a new violation;
//   - the whole editable tree is SNAPSHOTTED first, so the run can be undone;
//   - when the session ends, the SERVER collects the evidence — every file
//     changed (a diff each), the stated checks before vs after (a violation
//     this run introduced is named), the tests that reach the changes — and
//     Claude's own summary is labelled a self-report;
//   - a person ACCEPTS (keep) or REJECTS (restore the snapshot).
//
// The orchestrated run (work_run.ts / orchestration.ts) is untouched and one
// toggle away in the panel. This module is the record, the stream parser,
// the settings builder and the tree snapshot; the spawn lives in
// hooked_runner.ts.

import * as fs from "fs";
import * as path from "path";
import { createHash } from "crypto";
import { shouldSkipDir } from "./languages.ts";
import { lineDiff } from "./work_worker.ts";
import { ensurePrivateIgnore } from "./local_guard.ts";
import { STATED_FILES, STATED_DIRS } from "./stated_files.ts";
import { currentScope, leftLines, overCapMessage, scopeTests, type LeftReason, type SnapshotScope } from "./snapshot_scope.ts";

import type { HookedRun, HookedRunChange, HookedRunEvent, HookedRunListing } from "../shared/hooked_run_wire.ts";
export type { HookedRun, HookedRunChange, HookedRunEvent } from "../shared/hooked_run_wire.ts";

export const HOOKED_RUN_FILE = path.join(".vibegraph", "hooked-run.json");
export { QUESTION_RE } from "./hooked_stream.ts";
export const HOOKED_SNAP_DIR = path.join(".vibegraph", "work-snapshots", "hooked");
// 2026-10-26: a long run's start was dropped at 300 (each tool call is one event)
const MAX_EVENTS = 1500;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_SNAPSHOT_BYTES = 300 * 1024 * 1024;

// ── the record ──────────────────────────────────────────────────────────

export function loadHookedRun(root: string): HookedRun | null {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(root, HOOKED_RUN_FILE), "utf-8"));
    return r && r.version === 1 && typeof r.id === "string" ? r as HookedRun : null;
  } catch { return null; }
}

export function saveHookedRun(root: string, run: HookedRun): void {
  ensurePrivateIgnore(root);
  const p = path.join(root, HOOKED_RUN_FILE);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(`${p}.tmp`, JSON.stringify(run, null, 2) + "\n");
  fs.renameSync(`${p}.tmp`, p);
}

export function pushEvent(run: HookedRun, e: Omit<HookedRunEvent, "at">): void {
  run.events.push({ at: new Date().toISOString(), ...e });
  if (run.events.length > MAX_EVENTS) run.events.splice(0, run.events.length - MAX_EVENTS);
}

/** A task is text a person typed: bounded, never empty. */
export function validTask(t: unknown): t is string {
  return typeof t === "string" && t.trim().length > 0 && t.length <= 20_000;
}

// ── the hooks, as Claude Code settings ──────────────────────────────────

/** The four hooks `init --hooks` installs (scripts/cli/init.mjs HOOK_SPECS),
 *  as an inline `--settings` object. `cli` is how to invoke the
 *  vibegraph-knowledge CLI; `env` pins the Python the server uses. */
export function hookSettings(root: string, cli: string[], env: Record<string, string>): object {
  const q = (s: string) => `"${String(s).replace(/(["\\$`])/g, "\\$1")}"`;
  const cmd = (event: string) => [...Object.entries(env).map(([k, v]) => `${k}=${q(v)}`), ...cli.map(q), "hook", event, "--root", q(root), "--vg-hook"].join(" ");
  const spec = (event: string, timeout: number, matcher?: string) => [{ ...(matcher ? { matcher } : {}), hooks: [{ type: "command", command: cmd(event), timeout }] }];
  return {
    hooks: {
      SessionStart: spec("session-start", 60),
      UserPromptSubmit: spec("prompt", 60),
      PostToolUse: spec("post-edit", 120, "Write|Edit|MultiEdit|NotebookEdit|Bash"),
      Stop: spec("stop", 180),
    },
  };
}

/** The project already carries VibeGraph's hooks (`init --hooks`): Claude
 *  Code loads them itself, and injecting them again would run each twice. */
export function projectHasHooks(root: string): boolean {
  try { return fs.readFileSync(path.join(root, ".claude", "settings.local.json"), "utf-8").includes("--vg-hook"); } catch { return false; }
}

// ── the stream (hooked_stream.ts since 2026-10-26) ───────────────────────

export { parseStreamLine, hookLogEvent } from "./hooked_stream.ts";

/** A tool call's result reaches the call it answers (by the call's id). */
export function attachResult(run: HookedRun, r: { callId: string; ok: boolean; text: string; lines: number }): boolean {
  for (let i = run.events.length - 1; i >= 0; i--) {
    const e = run.events[i];
    if (e.kind === "tool" && e.callId === r.callId) { e.result = { ok: r.ok, text: r.text, lines: r.lines }; return true; }
  }
  return false;
}

/** An event that happened at `at` (the hook log's), in its place by time. */
export function insertEvent(run: HookedRun, e: HookedRunEvent): void {
  let i = run.events.length;
  while (i > 0 && run.events[i - 1].at > e.at) i--;
  run.events.splice(i, 0, e);
  if (run.events.length > MAX_EVENTS) run.events.splice(0, run.events.length - MAX_EVENTS);
}

// ── earlier runs (2026-10-26, field use: a stage's run was gone once the next began)

export const HOOKED_RUNS_DIR = path.join(".vibegraph", "hooked-runs");
const KEEP_RUNS = 30;
const runFile = (root: string, id: string) => path.join(root, HOOKED_RUNS_DIR, `${id}.json`);

/** Keep a run that has ended, for the list of recent runs; the oldest go past 30. */
export function archiveHookedRun(root: string, run: HookedRun): void {
  if (!/^h[a-z0-9]+$/.test(run.id)) return;
  ensurePrivateIgnore(root);
  try {
    fs.mkdirSync(path.join(root, HOOKED_RUNS_DIR), { recursive: true });
    fs.writeFileSync(runFile(root, run.id), JSON.stringify(run) + "\n");
    const all = fs.readdirSync(path.join(root, HOOKED_RUNS_DIR)).filter((f) => /^h[a-z0-9]+\.json$/.test(f)).sort();
    for (const f of all.slice(0, Math.max(0, all.length - KEEP_RUNS))) fs.rmSync(path.join(root, HOOKED_RUNS_DIR, f), { force: true });
  } catch { /* a list, not the evidence: the run itself is kept in hooked-run.json */ }
}

export function loadArchivedRun(root: string, id: string): HookedRun | null {
  if (!/^h[a-z0-9]+$/.test(id)) return null;
  try { const r = JSON.parse(fs.readFileSync(runFile(root, id), "utf-8")); return r?.version === 1 ? r as HookedRun : null; } catch { return null; }
}

/** Earlier runs, newest first (the current one excluded). */
export function listHookedRuns(root: string, exceptId?: string): HookedRunListing[] {
  let names: string[] = [];
  try { names = fs.readdirSync(path.join(root, HOOKED_RUNS_DIR)).filter((f) => /^h[a-z0-9]+\.json$/.test(f)); } catch { return []; }
  const out: HookedRunListing[] = [];
  for (const f of names) {
    const r = loadArchivedRun(root, f.replace(/\.json$/, ""));
    if (!r || r.id === exceptId) continue;
    out.push({
      id: r.id, task: r.task.split("\n")[0].slice(0, 160), status: r.status, startedAt: r.startedAt, ...(r.endedAt ? { endedAt: r.endedAt } : {}),
      model: r.model, files: r.changes?.length ?? 0, introduced: r.check?.introduced.length ?? 0, costUsd: r.totals?.costUsd ?? null, ...(r.stage ? { stage: r.stage } : {}),
    });
  }
  return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

// ── the tree snapshot ───────────────────────────────────────────────────

/** 2026-10-16 (review: a run could loosen a stated rule, the evidence then
 *  read the loosened rule, and Reject left it loosened) — what the project
 *  STATES under .vibegraph/ is snapshotted with the code: a change to it is
 *  listed as evidence and undone by Reject. Caches, exports, run records and
 *  the snapshots themselves are not. */
export { STATED_FILES, STATED_DIRS } from "./stated_files.ts";
export const isStated = (rel: string) => rel.startsWith(".vibegraph/");

export interface EditableTree {
  files: string[];
  /** files over 2 MB: not copied, and never read as "added" after the run */
  large: string[];
  /** folders the project leaves out (snapshot_scope.ts), with the file that says so */
  left: Array<{ path: string; why: LeftReason }>;
  ignoredFiles: number;
  /** every folder walked, so Reject removes only folders the run created */
  dirs: string[];
  skipped: number;
  scope: SnapshotScope;
}

/** Every file a session could edit: under the root, outside dot / build /
 *  dependency directories and what .vibegraphignore or .gitignore names,
 *  never a `.env*`, at most 2 MB each, and the project's stated files under
 *  .vibegraph/. `scope` is the one a snapshot recorded, when comparing. */
export function editableFiles(root: string, scope: SnapshotScope = currentScope(root)): EditableTree {
  const tests = scopeTests(scope);
  const files: string[] = [], large: string[] = [], dirs: string[] = [];
  const left: EditableTree["left"] = [];
  let ignoredFiles = 0;
  const walk = (dir: string, stated: boolean) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      const rel = path.relative(root, abs).split(path.sep).join("/");
      if (e.isDirectory()) {
        if (shouldSkipDir(e.name)) continue;
        const why = stated ? null : tests.dir(rel);
        if (why) { left.push({ path: `${rel}/`, why }); continue; }
        dirs.push(rel);
        walk(abs, stated);
        continue;
      }
      if (!e.isFile() || e.name.startsWith(".env")) continue;
      if (!stated && tests.file(rel)) { ignoredFiles++; continue; }
      if (fs.statSync(abs).size > MAX_FILE_BYTES) { large.push(rel); continue; }
      files.push(rel);
    }
  };
  walk(root, false);
  const vg = path.join(root, ".vibegraph");
  for (const f of STATED_FILES) if (fs.existsSync(path.join(vg, f)) && fs.statSync(path.join(vg, f)).isFile()) files.push(`.vibegraph/${f}`);
  for (const d of STATED_DIRS) if (fs.existsSync(path.join(vg, d))) { dirs.push(`.vibegraph/${d}`); walk(path.join(vg, d), true); }
  return { files: [...new Set(files)].sort(), large, left, ignoredFiles, dirs, skipped: large.length, scope };
}

const sha = (b: Buffer) => createHash("sha1").update(b).digest("hex");

interface ScopeRecord { scope: SnapshotScope; large: string[]; dirs: string[] }
const scopeFile = (root: string, runId: string) => path.join(root, HOOKED_SNAP_DIR, runId, "scope.json");
function readScope(root: string, runId: string): ScopeRecord | null {
  try { return JSON.parse(fs.readFileSync(scopeFile(root, runId), "utf-8")); } catch { return null; }
}

/** Copy every editable file aside (the undo) with a hash manifest (the
 *  comparison). Refuses a tree over the size cap rather than half-copying,
 *  naming the folders that make it big and the line that leaves one out. */
export function snapshotTree(root: string, runId: string, cap = MAX_SNAPSHOT_BYTES): { ok: true; files: number; bytes: number; skipped: number; left: string[] } | { ok: false; error: string } {
  const tree = editableFiles(root);
  const { files, skipped } = tree;
  const sized = files.map((f) => [f, fs.statSync(path.join(root, f)).size] as const);
  const bytes = sized.reduce((s, [, b]) => s + b, 0);
  if (bytes > cap) return { ok: false, error: overCapMessage({ bytes, cap, sized, scope: tree.scope }) };
  const dir = path.join(root, HOOKED_SNAP_DIR, runId);
  ensurePrivateIgnore(root);
  fs.rmSync(dir, { recursive: true, force: true });
  const manifest: Record<string, string> = {};
  for (const f of files) {
    const buf = fs.readFileSync(path.join(root, f));
    manifest[f] = sha(buf);
    const dest = path.join(dir, "files", f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  fs.writeFileSync(scopeFile(root, runId), JSON.stringify({ scope: tree.scope, large: tree.large, dirs: tree.dirs } satisfies ScopeRecord));
  return { ok: true, files: files.length, bytes, skipped, left: leftLines(tree.left, tree.large.length, tree.ignoredFiles) };
}

function readManifest(root: string, runId: string): Record<string, string> | null {
  try { return JSON.parse(fs.readFileSync(path.join(root, HOOKED_SNAP_DIR, runId, "manifest.json"), "utf-8")); } catch { return null; }
}

const isText = (b: Buffer) => !b.subarray(0, 8000).includes(0);

/** What the run changed, against the snapshot: a diff per text file. */
export function compareTree(root: string, runId: string): HookedRunChange[] {
  const manifest = readManifest(root, runId);
  if (!manifest) return [];
  const snapFile = (f: string) => path.join(root, HOOKED_SNAP_DIR, runId, "files", f);
  // the scope the snapshot was taken under, not today's: a run that edits
  // .gitignore must not make an ignored folder read as added (Reject deletes added)
  const rec = readScope(root, runId);
  const now = editableFiles(root, rec?.scope).files;
  const largeAtStart = new Set(rec?.large ?? []);
  const changes: HookedRunChange[] = [];
  const text = (b: Buffer | null) => (b && isText(b) ? b.toString("utf-8") : null);
  for (const f of now) {
    const cur = fs.readFileSync(path.join(root, f));
    if (!(f in manifest)) {
      // over 2 MB at the start, so never copied: it is not the run's to delete
      if (largeAtStart.has(f)) continue;
      changes.push({ file: f, status: "added", diff: text(cur) !== null ? lineDiff("", text(cur)!) : "(binary file)", ...(isStated(f) ? { stated: true } : {}) });
    } else if (sha(cur) !== manifest[f]) {
      const pre = fs.readFileSync(snapFile(f));
      changes.push({ file: f, status: "modified", diff: text(pre) !== null && text(cur) !== null ? lineDiff(text(pre)!, text(cur)!) : "(binary file)", ...(isStated(f) ? { stated: true } : {}) });
    }
  }
  const nowSet = new Set(now);
  for (const f of Object.keys(manifest)) {
    if (nowSet.has(f)) continue;
    const stated = isStated(f) ? { stated: true } : {};
    // grown past 2 MB is a change, not a deletion (Reject still puts the old bytes back)
    if (fs.existsSync(path.join(root, f))) changes.push({ file: f, status: "modified", diff: "(now over 2 MB: not compared line by line)", ...stated });
    else changes.push({ file: f, status: "deleted", diff: "", ...stated });
  }
  return changes.sort((a, b) => a.file.localeCompare(b.file));
}

/** Undo: modified and deleted files get their snapshot bytes back, added
 *  files are removed, and so is a folder the run created that is empty now.
 *  Returns the files it touched. */
export function restoreTree(root: string, runId: string, changes: HookedRunChange[]): string[] {
  const touched: string[] = [];
  const rec = readScope(root, runId);
  const existed = new Set(rec?.dirs ?? []);
  const pruneUp = (rel: string) => {
    for (let d = path.posix.dirname(rel); rec && d !== "." && !existed.has(d); d = path.posix.dirname(d)) {
      try { fs.rmdirSync(path.join(root, d)); } catch { return; } // not empty, or gone
    }
  };
  for (const c of changes) {
    const abs = path.join(root, c.file);
    if (!abs.startsWith(path.resolve(root))) continue;
    if (c.status === "added") { fs.rmSync(abs, { force: true }); touched.push(c.file); pruneUp(c.file); continue; }
    const src = path.join(root, HOOKED_SNAP_DIR, runId, "files", c.file);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.copyFileSync(src, abs);
    touched.push(c.file);
  }
  return touched;
}

/** The snapshot's copy of the tree, as a project root: `.vibegraph/constraints.json`
 *  there is the stated rules as they stood when the run began. */
export const snapshotRoot = (root: string, runId: string) => path.join(root, HOOKED_SNAP_DIR, runId, "files");

export function dropSnapshot(root: string, runId: string): void {
  fs.rmSync(path.join(root, HOOKED_SNAP_DIR, runId), { recursive: true, force: true });
}
