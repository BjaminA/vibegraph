// What a project STATES under .vibegraph/ (moved out of hooked_run.ts
// 2026-10-23, which re-exports it): the rules, groups, Brief, plan, specs,
// skills and seeds a person wrote or ratified. A hooked run snapshots them
// with the code; and they are meant to travel with it.
//
// 2026-10-23, from a field review: a project ignored all of `.vibegraph/` in
// its own .gitignore, so the rules a person had ratified existed on one
// machine. A pull request could not carry them and `check` in CI had nothing
// to check: a rule nobody else has is a rule that stops being kept.
// `decisionSharing` says which stated files git ignores or has never seen.
// VibeGraph's own ignores are narrower: `.vibegraph/knowledge/` (generated)
// and `.vibegraph/.gitignore`'s run copies (local_guard.ts).

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const STATED_FILES = ["constraints.json", "plan.json", "plan-scope.json", "document-trust.json", "architecture.json", "skills.json", "direction.json", "brief.json", "docs.json", "manual_seeds.json", "operations.json", "models.json"];
export const STATED_DIRS = ["software", "thread-skills", "topology"];
/** Stated, but per machine: an endpoint for a local model is not the team's. */
const LOCAL_ONLY = new Set(["models.json"]);

export interface DecisionSharing {
  /** stated files present, as `.vibegraph/<path>` */
  present: string[];
  tracked: string[];
  /** ignored, each with the rule that ignores it (`<file>:<line>:<pattern>`) */
  ignored: Array<{ path: string; by: string }>;
  /** neither committed nor ignored: new, not added yet */
  untracked: string[];
}

function statedPresent(root: string): string[] {
  const vg = path.join(root, ".vibegraph");
  const out: string[] = [];
  for (const f of STATED_FILES) if (!LOCAL_ONLY.has(f) && fs.existsSync(path.join(vg, f))) out.push(`.vibegraph/${f}`);
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (out.length > 400) return;
      if (e.isDirectory()) walk(path.join(dir, e.name), `${rel}/${e.name}`);
      else if (e.isFile()) out.push(`${rel}/${e.name}`);
    }
  };
  for (const d of STATED_DIRS) if (fs.existsSync(path.join(vg, d))) walk(path.join(vg, d), `.vibegraph/${d}`);
  return out;
}

/** Which stated files git tracks, ignores or has never seen; null outside a
 *  git repository or when nothing is stated yet. */
export function decisionSharing(root: string): DecisionSharing | null {
  const present = statedPresent(root);
  if (!present.length) return null;
  const git = (args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 * 1024 * 1024 });
  let tracked: Set<string>;
  try { tracked = new Set(git(["ls-files", "--", ".vibegraph"]).split("\n").filter(Boolean)); } catch { return null; }
  const rest = present.filter((p) => !tracked.has(p));
  const ignored: DecisionSharing["ignored"] = [];
  if (rest.length) {
    let out = "";
    // exit 1 = none of them is ignored; the output is then empty
    try { out = git(["check-ignore", "-v", "--", ...rest]); } catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
    for (const line of out.split("\n").filter(Boolean)) {
      const [by, p] = line.split("\t");
      if (p) ignored.push({ path: p.trim(), by: by.trim() });
    }
  }
  const ig = new Set(ignored.map((i) => i.path));
  return { present, tracked: present.filter((p) => tracked.has(p)), ignored, untracked: rest.filter((p) => !ig.has(p)) };
}

/** `.vibegraph/software/a.json` + `…/b.json` → "software/ (2 files)". */
function names(paths: string[]): string {
  const top = new Map<string, number>();
  for (const p of paths) {
    const rel = p.replace(/^\.vibegraph\//, "");
    const head = rel.includes("/") ? `${rel.split("/")[0]}/` : rel;
    top.set(head, (top.get(head) ?? 0) + 1);
  }
  return [...top].map(([h, n]) => (h.endsWith("/") ? `${h} (${n} file${n === 1 ? "" : "s"})` : h)).join(", ");
}

/** One line a person can act on, or null when every stated file is committed. */
export function sharingAdvice(s: DecisionSharing | null): string | null {
  if (!s) return null;
  if (s.ignored.length) {
    const rules = [...new Set(s.ignored.map((i) => i.by))].slice(0, 3).join("; ");
    return `the project's decisions under .vibegraph/ are ignored by git (${rules}): ${names(s.ignored.map((i) => i.path))}. They exist on this machine only: a pull request cannot carry the ratified rules, groups and Brief, and \`check\` in CI has nothing to check. Ignore only .vibegraph/knowledge/ (generated; .vibegraph/.gitignore already keeps run copies out) and commit the rest`;
  }
  if (s.untracked.length) return `the project's decisions under .vibegraph/ are not committed yet: ${names(s.untracked)}. Commit them so they travel with the code and \`check\` can run in CI`;
  return null;
}

/** Whether git carries one stated file, in a line a person can act on
 *  (2026-10-26, from field use: a plan made in the GUI lived on one machine and
 *  nothing said so; the panel and `plan init` now do). The panel asks on every
 *  plan read, so git is asked again only when the file, an ignore file or the
 *  index moved. */
export type FileSharing = { level: "ignored"; by: string; text: string } | { level: "untracked"; text: string };
const gitDirs = new Map<string, string | null>();
const sharingMemo = new Map<string, { key: string; out: FileSharing | null }>();
export function fileSharing(root: string, rel: string, what: string): FileSharing | null {
  const git = (args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000 });
  if (!gitDirs.has(root)) { try { gitDirs.set(root, git(["rev-parse", "--absolute-git-dir"]).trim()); } catch { gitDirs.set(root, null); } }
  const gitDir = gitDirs.get(root);
  if (!gitDir || !fs.existsSync(path.join(root, rel))) return null;
  const mt = (p: string) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
  const key = [path.join(root, rel), path.join(root, ".gitignore"), path.join(root, ".vibegraph", ".gitignore"), path.join(gitDir, "index"), path.join(gitDir, "info", "exclude")].map(mt).join("|");
  const memo = sharingMemo.get(`${root}\0${rel}`);
  if (memo?.key === key) return memo.out;
  let out: FileSharing | null = null;
  try { git(["ls-files", "--error-unmatch", "--", rel]); } catch {
    let by = "";
    try { by = git(["check-ignore", "-v", "--", rel]).split("\t")[0].trim(); } catch { /* exit 1: not ignored */ }
    out = by
      ? { level: "ignored", by, text: `git ignores ${rel} (${by}), so ${what} exists on this machine only: a teammate, another clone and CI never see it. Ignore only .vibegraph/knowledge/ (generated) and commit ${rel}` }
      : { level: "untracked", text: `${rel} is not committed yet: commit it so ${what} travels with the code` };
  }
  sharingMemo.set(`${root}\0${rel}`, { key, out });
  return out;
}
