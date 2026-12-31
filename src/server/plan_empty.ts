// Why a plan has no packet, and what to do next (2026-12-28,
// bench/hypotheses/h034-empty-plans.md). plan_work matches the exact names a
// task writes; a task in ordinary words writes none, and the empty plan read
// like "nothing to do here". It now gives ONE cause and ONE next step:
//
//   no-thread       names code VibeGraph read that no thread reaches
//   not-read        names a file of the project that VibeGraph did not read
//   not-found       writes a code-shaped name that nothing in the project has
//   names-no-code   writes no code-shaped name at all
//
// Beside the last two it lists folders and the places of tested rules whose
// names happen to be words of the task. Those are NOT matches and never make a
// packet: a shared word is not evidence that the task is about that folder.
//
// Pure, apart from `projectFiles`, which asks git and is called only when a
// plan is empty.

import { execFileSync } from "node:child_process";
import { anchorNames, rulePlaces } from "./rule_anchors.ts";
import type { Constraint } from "./constraint_store.ts";
import { tokenizeQuestion } from "./thread_remit.ts";

export type EmptyCause = "no-thread" | "not-read" | "not-found" | "names-no-code";

export interface EmptyPlan {
  cause: EmptyCause;
  /** the names in the task the cause is about, with the file each is in when known */
  names: Array<{ name: string; file?: string }>;
  /** the cause, one sentence */
  why: string;
  /** what to do next, one line */
  next: string;
  /** folders and tested rules' places that share a word with the task. Not matches. */
  alsoInTask: Array<{ word: string; kind: "folder" | "rule place"; where: string[]; more: number }>;
}

interface IrLike { nodes?: Array<{ id: string; type?: string; name?: string; line?: number; parentId?: string | null }> }

export interface EmptyPlanFacts {
  /** the files VibeGraph read, by project path */
  files: Record<string, IrLike>;
  /** every file of the project, read or not; null when that cannot be known */
  projectFiles?: () => string[] | null;
  rules?: readonly Constraint[];
}

const PATHLIKE = /[A-Za-z0-9_\-.()[\]@+]+(?:\/[A-Za-z0-9_\-.()[\]@+]+)+|[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+/g;
const MAX_NAMES = 5, MAX_ALSO = 8, MAX_WHERE = 3;
const tick = (s: string) => `\`${s}\``;
const baseOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** The project's files as git lists them (tracked, or new and not ignored); null outside git. */
export function projectFilesOf(root: string): string[] | null {
  try {
    return execFileSync("git", ["-C", root, "ls-files", "-z", "-co", "--exclude-standard"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 }).split("\0").filter(Boolean);
  } catch { return null; }
}

function fileNamed(name: string, files: readonly string[]): string | undefined {
  return files.find((f) => f === name) ?? files.find((f) => f.endsWith(`/${name}`));
}

/** Does `name` stand in the text as whole words? `people-search` also matches "people search". */
function wordIn(name: string, text: string): boolean {
  const words = name.split(/[-_\s]+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return words.length > 0 && new RegExp(`(?<![\\p{L}\\p{N}_])${words.join("[-_\\s]+")}(?![\\p{L}\\p{N}_])`, "iu").test(text);
}

function alsoInTask(task: string, facts: EmptyPlanFacts, all: readonly string[]): EmptyPlan["alsoInTask"] {
  const folders = new Map<string, Set<string>>();
  for (const f of all) {
    const parts = f.split("/").slice(0, -1);
    parts.forEach((p, i) => {
      if (p.length < 3 || p.startsWith(".")) return;
      if (!folders.has(p)) folders.set(p, new Set());
      folders.get(p)!.add(`${parts.slice(0, i + 1).join("/")}/`);
    });
  }
  const out: EmptyPlan["alsoInTask"] = [];
  const row = (word: string, kind: "folder" | "rule place", where: string[]) =>
    out.push({ word, kind, where: where.slice(0, MAX_WHERE), more: Math.max(0, where.length - MAX_WHERE) });
  const checked = (facts.rules ?? []).filter((c) => c.check || c.checks?.length);
  const places = rulePlaces(checked, facts.files, { max: Infinity });
  const byName = new Map<string, Set<string>>();
  for (const c of checked) for (const n of anchorNames(c)) for (const p of places.get(c.id) ?? []) {
    if (p.name !== n) continue;
    if (!byName.has(n)) byName.set(n, new Set());
    byName.get(n)!.add(`${p.file}:${p.line} (rule ${c.id})`);
  }
  for (const [n, where] of [...byName].sort(([a], [b]) => (a < b ? -1 : 1))) if (wordIn(n, task)) row(n, "rule place", [...where].sort());
  for (const [n, where] of [...folders].sort(([a, x], [b, y]) => x.size - y.size || (a < b ? -1 : 1))) if (wordIn(n, task)) row(n, "folder", [...where].sort());
  return out.slice(0, MAX_ALSO);
}

/** One cause and one next step for a task that matched no thread. `reached`: every file some thread reaches. */
export function explainEmptyPlan(task: string, facts: EmptyPlanFacts, reached: ReadonlySet<string>): EmptyPlan {
  const read = Object.keys(facts.files);
  const all = facts.projectFiles?.() ?? null;
  const known = all ? [...new Set([...all, ...read])] : read;
  const t = tokenizeQuestion(task);
  const written = [...new Set([...t.files, ...t.nodeIds, ...t.symbols])];
  const paths = [...new Set([...written, ...(task.match(PATHLIKE) ?? []).map((p) => p.replace(/^[(./]+|[).]+$/g, ""))])];

  const defs = new Map<string, string>();
  for (const [f, ir] of Object.entries(facts.files)) for (const n of ir.nodes ?? []) {
    if (n.name && (n.type === "function_def" || n.type === "class_def") && !defs.has(n.name)) defs.set(n.name, f);
  }
  // a task may write one file twice, by name and by path: say it once
  const once = <T extends { file: string }>(hits: T[]) => hits.filter((h, i) => hits.findIndex((x) => x.file === h.file) === i);
  const readHits = once(paths.flatMap((name) => {
    const file = fileNamed(name, read) ?? defs.get(name) ?? defs.get(name.slice(Math.max(name.lastIndexOf("."), name.lastIndexOf(":")) + 1));
    return file ? [{ name, file }] : [];
  }));
  const unreadHits = all ? once(paths.flatMap((name) => { const file = fileNamed(name, all); return file && !facts.files[file] ? [{ name, file }] : []; })) : [];

  const list = (names: EmptyPlan["names"]) => names.slice(0, MAX_NAMES).map((n) => (n.file && baseOf(n.file) !== n.name && n.file !== n.name ? `${tick(n.name)} (${n.file})` : tick(n.name))).join(", ")
    + (names.length > MAX_NAMES ? ` and ${names.length - MAX_NAMES} more` : "");
  const base = { alsoInTask: [] as EmptyPlan["alsoInTask"] };
  if (readHits.length) {
    // a function no thread steps through can sit in a file one does reach: naming that file plans it
    const near = readHits.find((h) => reached.has(h.file) && h.file !== h.name);
    return { ...base, cause: "no-thread", names: readHits,
      why: `the task names ${list(readHits)}, which VibeGraph read but no thread runs through`,
      next: near ? `Name its file in the task and plan again: ${tick(near.file)}.`
        : `Open ${tick(readHits[0].file)} directly, or make it a thread: ${tick(`vibegraph-knowledge seeds add ${readHits[0].file}`)}.` };
  }
  if (unreadHits.length) return { ...base, cause: "not-read", names: unreadHits,
    why: `the task names ${list(unreadHits)}, which VibeGraph did not read, so nothing here describes it`,
    next: `Work from ${tick(unreadHits[0].file)} itself.` };
  const also = alsoInTask(task, facts, known);
  if (written.length) return { cause: "not-found", names: written.map((name) => ({ name })), alsoInTask: also,
    why: `the task writes ${list(written.map((name) => ({ name })))}, and no file, function or class VibeGraph knows of has that name`,
    next: "If the task creates it, name the existing code it will connect to and plan again; if not, check the spelling." };
  return { cause: "names-no-code", names: [], alsoInTask: also,
    why: "the task names no code: no file, function, class or node id",
    next: "Name a file or a function the task touches and plan again." };
}

/** The lines a reader sees: the cause, the next step, then the shared words, called what they are. */
export function emptyPlanLines(e: EmptyPlan): string[] {
  return [
    `**This plan is empty because ${e.why}.**`,
    `**Next:** ${e.next}`,
    ...(e.alsoInTask.length ? ["", "Names that also appear in the task (a shared word, not a match; no packet is made from them):",
      ...e.alsoInTask.map((a) => `- ${tick(a.word)}, ${a.kind}: ${a.where.map(tick).join(", ")}${a.more ? ` and ${a.more} more` : ""}`)] : []),
  ];
}
