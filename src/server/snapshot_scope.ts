// What the Agent Manager's snapshot leaves out, and why (2026-10-26, from field
// use: a project's 833 MB data folder, ignored by git and of no use to the run,
// counted toward the snapshot cap, and the refusal named neither the folder nor
// a way past it). The snapshot now leaves out what the project already says is
// not its source: what .vibegraphignore names (VibeGraph does not read it
// either) and what .gitignore names, asked of git itself so its whole rule set
// applies (nested ignore files, negations, the global excludes).
//
// The scope is RECORDED with the snapshot, so the comparison after the run
// walks exactly what was copied: a run that edits .gitignore cannot make an
// ignored folder read as "added" and have Reject delete it.

import { gitIgnoredPaths, ignoreFrom, projectIgnore } from "./project_ignore.ts";

export interface SnapshotScope {
  /** .vibegraphignore and VG_IGNORE, as they stood */
  patterns: string[];
  /** what git ignored (a folder ends in "/"); null when no git repository holds the root */
  gitIgnored: string[] | null;
}

export type LeftReason = ".vibegraphignore" | ".gitignore";

// moved to project_ignore.ts (2026-10-28), where every walker reads it
export { gitIgnoredPaths };

export const currentScope = (root: string): SnapshotScope => ({ patterns: projectIgnore(root).patterns, gitIgnored: gitIgnoredPaths(root) });

/** Why a project-relative folder or file is left out, or null when it is in. */
export function scopeTests(scope: SnapshotScope) {
  const ig = ignoreFrom(scope.patterns);
  const gitDirs = new Set<string>();
  const gitFiles = new Set<string>();
  for (const p of scope.gitIgnored ?? []) (p.endsWith("/") ? gitDirs.add(p.slice(0, -1)) : gitFiles.add(p));
  return {
    dir: (rel: string): LeftReason | null => (ig.skipDir(rel) ? ".vibegraphignore" : gitDirs.has(rel) ? ".gitignore" : null),
    file: (rel: string): LeftReason | null => (ig.skipFile(rel) ? ".vibegraphignore" : gitFiles.has(rel) ? ".gitignore" : null),
  };
}

const MiB = 1024 * 1024;
export const mb = (b: number) => `${Math.round(b / MiB)} MB`;

export interface BigFolder { dir: string; bytes: number; mostly?: { dir: string; bytes: number } }

/** The top-level folders holding the most bytes, each with the subfolder that
 *  holds most of it when one does (70% or more), so the line to add is clear. */
export function largestFolders(sized: ReadonlyArray<readonly [string, number]>, n = 3): BigFolder[] {
  const bytes = new Map<string, number>();
  const kids = new Map<string, Set<string>>();
  for (const [f, b] of sized) {
    const parts = f.split("/");
    for (let i = 1; i < parts.length; i++) {
      const d = parts.slice(0, i).join("/");
      bytes.set(d, (bytes.get(d) ?? 0) + b);
      const parent = parts.slice(0, i - 1).join("/");
      if (!kids.has(parent)) kids.set(parent, new Set());
      kids.get(parent)!.add(d);
    }
  }
  const biggest = (d: string) => [...(kids.get(d) ?? [])].sort((a, b) => bytes.get(b)! - bytes.get(a)!);
  return biggest("").slice(0, n).map((dir) => {
    const total = bytes.get(dir)!;
    let inner = dir;
    for (let next = biggest(inner)[0]; next && bytes.get(next)! >= total * 0.7; next = biggest(inner)[0]) inner = next;
    return { dir, bytes: total, ...(inner !== dir ? { mostly: { dir: inner, bytes: bytes.get(inner)! } } : {}) };
  });
}

/** The refusal: how big, which folders, and the line that leaves one out. */
export function overCapMessage(o: { bytes: number; cap: number; sized: ReadonlyArray<readonly [string, number]>; scope: SnapshotScope }): string {
  const big = largestFolders(o.sized);
  const list = big.map((f) => `${f.dir}/ ${mb(f.bytes)}${f.mostly ? ` (mostly ${f.mostly.dir}/)` : ""}`).join(", ");
  const git = o.scope.gitIgnored === null
    ? " No git repository holds this folder, so .gitignore was not read."
    : " What .gitignore names is left out already.";
  return `the editable tree is ${mb(o.bytes)}, over the ${mb(o.cap)} snapshot cap, and a run that cannot be undone is not started.`
    + (list ? ` The largest folders: ${list}.` : "")
    + (big[0] ? ` To leave a folder out, add it to .vibegraphignore, for example the line /${big[0].dir}/ (VibeGraph then neither reads nor snapshots it, and Reject leaves it as it is).` : "")
    + git;
}

/** What a run's record says the snapshot left out, short enough to show. */
export function leftLines(left: ReadonlyArray<{ path: string; why: LeftReason }>, large: number, ignoredFiles: number, max = 8): string[] {
  const out = left.slice(0, max).map((l) => `${l.path} (${l.why})`);
  if (left.length > max) out.push(`${left.length - max} more folders`);
  if (ignoredFiles) out.push(`${ignoredFiles} ignored file${ignoredFiles === 1 ? "" : "s"}`);
  if (large) out.push(`${large} file${large === 1 ? "" : "s"} over 2 MB`);
  return out;
}
