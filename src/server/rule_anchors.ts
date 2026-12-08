// h013 (bench/hypotheses/h013-anchored-delivery.md): a delivered rule says
// WHERE in the code the thing it is about sits. A rule reached a session as a
// sentence about no file in particular; on the bench's D1 task a run that
// looked at the list the rule is about kept it in 18 of 18, a run that did not
// in 3 of 14, with the rule in front of every one of them.
//
// An anchor is a LOCATION, never the code: `__all__` at src/x.py:559. Where it
// comes from:
//   - a rule with a check: the names its check targets;
//   - a prose rule: the code-shaped words it writes in backticks.
// Each name is looked up as a DEFINITION (a function, class or assignment of
// that name) inside the rule's scope. For a prose rule that is a match on its
// words, and the rendering says so; it never claims the rule governs the line.
// Places rank by the files the caller prefers (a routed thread's own file,
// then the files it reaches), then by path.
//
// Two callers, two caps. The hooks (h013, off unless VG_ANCHORS=1) know the
// task's thread and keep three places. A context file (h029, context_file.mjs)
// is written before any task, so it has no thread to rank by and lists every
// place in the rule's scope: a cap with no ranking would keep the first three
// by path, which says nothing about where the next task will work.

import { statedScopeFiles, type Constraint } from "./constraint_store.ts";

export const anchorsOn = (env: NodeJS.ProcessEnv = process.env): boolean => env.VG_ANCHORS === "1";

const MAX_PLACES = 3;
const DEFINES = new Set(["function_def", "class_def", "assignment"]);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

interface IrLike { nodes?: Array<{ id: string; type?: string; name?: string; line?: number; parentId?: string | null }> }

// A branch named in prose is not code: "land on `main`", "merged into `v5`".
// A bare default-branch name, or any word written beside "branch", is read as a
// branch. A rule about the function writes `main()` or `cli.main`, which still
// anchor. (Found on D1, h029: three rules saying "on `main`" listed 138
// functions named main each.) Check targets are names a person chose for a
// check, so they are never filtered.
const BRANCH_WORDS = new Set(["main", "master", "trunk", "develop"]);
const BRANCH_CONTEXT = /\bbranch(es)?\s*$/i;

function isBranchWord(word: string, text: string, at: number, end: number): boolean {
  if (BRANCH_WORDS.has(word)) return true;
  return BRANCH_CONTEXT.test(text.slice(Math.max(0, at - 12), at)) || /^\s*branch\b/i.test(text.slice(end, end + 10));
}

/** The names a rule is about: its check's targets, else its backticked code words. */
export function anchorNames(c: Pick<Constraint, "text" | "check" | "checks">): string[] {
  const out: string[] = [];
  const add = (s: unknown) => {
    if (typeof s !== "string") return;
    for (const piece of s.split(/[\s,{}|]+/)) {
      const t = piece.replace(/^[*:.]+|\(\)$/g, "").replace(/^.*:/, "");
      if (NAME.test(t) && !out.includes(t)) out.push(t);
    }
  };
  const checks = [...(c.checks ?? []), ...(c.check ? [c.check] : [])] as Array<Record<string, unknown>>;
  for (const k of checks) for (const key of ["target", "through", "guard"]) add(k?.[key]);
  if (!out.length) for (const m of c.text.matchAll(/`([^`\s]+)`/g)) {
    if (isBranchWord(m[1], c.text, m.index!, m.index! + m[0].length)) continue;
    add(m[1]);
  }
  return out;
}

export interface Place { file: string; line: number; name: string }

/** name → every definition of it, in file order then line order. */
function definitions(files: Record<string, IrLike>): Map<string, Place[]> {
  const out = new Map<string, Place[]>();
  for (const [file, ir] of Object.entries(files)) {
    const byId = new Map((ir.nodes ?? []).map((n) => [n.id, n]));
    for (const n of ir.nodes ?? []) {
      if (!n.name || !DEFINES.has(n.type ?? "") || typeof n.line !== "number") continue;
      const parent = n.parentId ? byId.get(n.parentId) : undefined;
      const keys = [n.name, ...(parent?.type === "class_def" && parent.name ? [`${parent.name}.${n.name}`] : [])];
      for (const k of keys) {
        if (!out.has(k)) out.set(k, []);
        out.get(k)!.push({ file, line: n.line, name: k });
      }
    }
  }
  return out;
}

export interface AnchorOptions {
  /** files to rank first (a routed thread's own files) */
  prefer?: readonly string[];
  /** most places per rule; default 3 (the hooks). `Infinity` lists every place in scope (a context file). */
  max?: number;
}

/** id → the places each rule's names are defined in its scope, ranked; rules with none are absent. */
export function rulePlaces(rules: readonly Constraint[], files: Record<string, IrLike>, opts: AnchorOptions = {}): Map<string, Place[]> {
  const out = new Map<string, Place[]>();
  const wanted = rules.map((c) => [c, anchorNames(c)] as const).filter(([, names]) => names.length);
  if (!wanted.length) return out;
  const defs = definitions(files);
  const rank = new Map((opts.prefer ?? []).map((f, i) => [f, i]));
  const order = (p: Place) => [rank.get(p.file) ?? Number.MAX_SAFE_INTEGER, p.file, p.line] as const;
  const cmp = (a: Place, b: Place) => {
    const [x, y] = [order(a), order(b)];
    return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2];
  };
  const max = opts.max ?? MAX_PLACES;
  for (const [c, names] of wanted) {
    const places = names.flatMap((n) => defs.get(n) ?? []);
    const inScope = c.scope?.all ? places : places.filter((p) => statedScopeFiles(c, [p.file]).length > 0);
    const picked = [...inScope].sort(cmp).slice(0, max);
    if (picked.length) out.set(c.id, picked);
  }
  return out;
}

/** id → "`name` at file:line[, …]" for each rule that has a place in its scope (the hooks' form). */
export function ruleAnchors(rules: readonly Constraint[], files: Record<string, IrLike>, opts: AnchorOptions = {}): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, places] of rulePlaces(rules, files, opts)) {
    out.set(id, places.map((p) => `\`${p.name}\` at ${p.file}:${p.line}`).join(", "));
  }
  return out;
}

/** The words an anchor is rendered with: a place to look, said as a match on the rule's words. */
export const anchorSuffix = (where: string): string => ` — where its words name code: ${where}`;
