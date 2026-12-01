// What a PROJECT says not to read (2026-10-07, from a real export: a repo kept
// 188 old copies of its Python under `_archive/`, the parse of them passed the
// parser's output buffer, and the CLI died with "parse_cst.py failed:" and an
// empty message — the only way through was exporting from a copy without the
// folder). `.vibegraphignore` at the project root, one pattern a line, read by
// every walker (the CLI's parse, the envelope cache, the server, the hooks):
//
//   _archive/        a folder of that name, anywhere   (a bare name: file or folder)
//   /data/           that folder at the project root only (a leading `/`, as in .gitignore)
//   legacy/old/      a path from the project root       (contains a `/`)
//   **/*.gen.py      a glob over the project-relative path
//   # …              a comment
//
// `VG_IGNORE` (comma-separated, the same forms) adds patterns for one run.
// What is skipped is REPORTED by the callers that already report skipped
// build directories — skipping in silence is how real source disappears.

import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { globRegExp } from "../shared/path_match.ts";

export const IGNORE_FILE = ".vibegraphignore";

export interface ProjectIgnore {
  /** what .vibegraphignore and VG_IGNORE name */
  patterns: string[];
  /** what git ignores, when a git repository holds the root (also skipped) */
  gitIgnored?: string[];
  /** a project-relative folder (posix) */
  skipDir(rel: string): boolean;
  /** a project-relative file (posix) */
  skipFile(rel: string): boolean;
}

export function parseIgnore(lines: string[]): Array<(rel: string, isDir: boolean) => boolean> {
  const tests: Array<(rel: string, isDir: boolean) => boolean> = [];
  for (const raw of lines) {
    let p = raw.trim();
    if (!p || p.startsWith("#")) continue;
    // 2026-10-26: a leading `/` anchors to the root, as .gitignore reads it
    // (it was dropped, so `/data/` also hid every `src/data/`)
    const anchored = p.startsWith("/");
    p = p.replace(/^\.\//, "").replace(/^\//, "");
    const dirOnly = p.endsWith("/");
    const core = p.replace(/\/+$/, "");
    if (!core) continue;
    if (/[*?]/.test(core)) {
      const re = globRegExp(core.includes("/") || anchored ? core : `**/${core}`);
      tests.push((rel, isDir) => (!dirOnly || isDir) && re.test(rel));
    } else if (core.includes("/") || anchored) {
      tests.push((rel, isDir) => (!dirOnly || isDir) && (rel === core || rel.startsWith(`${core}/`)));
    } else {
      tests.push((rel, isDir) => (!dirOnly || isDir) && rel.split("/").pop() === core);
    }
  }
  return tests;
}

/** What git ignores under the root, by every .gitignore (nested ones too) and
 *  the user's excludes, asked of git itself; a folder ends in "/". Null when no
 *  git repository holds the root. */
export function gitIgnoredPaths(root: string): string[] | null {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"], {
      encoding: "utf-8", timeout: 30_000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
    });
    return out.split("\0").filter(Boolean);
  } catch { return null; }
}

// a hook walks once per edit; git is asked at most once a few seconds per root
const GIT_MEMO = new Map<string, { at: number; paths: string[] | null }>();
function gitIgnoredRecent(root: string): string[] | null {
  const hit = GIT_MEMO.get(root);
  if (hit && Date.now() - hit.at < 5_000) return hit.paths;
  const paths = gitIgnoredPaths(root);
  GIT_MEMO.set(root, { at: Date.now(), paths });
  return paths;
}

/** `.vibegraphignore`, `VG_IGNORE`, and (2026-10-28, from a field review: the
 *  walk read copies a mobile build generates, which nested .gitignore files
 *  leave out) what git ignores. `VG_NO_GITIGNORE=1` reads git's rules no more. */
export function projectIgnore(root: string, env: NodeJS.ProcessEnv = process.env): ProjectIgnore {
  let lines: string[] = [];
  try { lines = fs.readFileSync(path.join(root, IGNORE_FILE), "utf-8").split(/\r?\n/); } catch { lines = []; }
  if (env.VG_IGNORE) lines.push(...env.VG_IGNORE.split(","));
  const own = ignoreFrom(lines.map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
  const git = env.VG_NO_GITIGNORE ? null : gitIgnoredRecent(root);
  if (!git?.length) return own;
  const dirs = new Set(git.filter((p) => p.endsWith("/")).map((p) => p.slice(0, -1)));
  const files = new Set(git.filter((p) => !p.endsWith("/")));
  const inDir = (rel: string) => rel.split("/").slice(0, -1).some((_, i, a) => dirs.has(a.slice(0, i + 1).join("/")));
  return {
    patterns: own.patterns,
    gitIgnored: git,
    skipDir: (rel) => own.skipDir(rel) || dirs.has(rel),
    skipFile: (rel) => own.skipFile(rel) || files.has(rel) || inDir(rel),
  };
}

/** The same reading over patterns already in hand (a snapshot records the
 *  ones it was taken under, so its comparison walks exactly what it copied). */
export function ignoreFrom(patterns: string[]): ProjectIgnore {
  const tests = parseIgnore(patterns);
  return {
    patterns,
    skipDir: (rel) => tests.some((t) => t(rel, true)),
    // a file is skipped when it, or any folder it sits in, is named
    skipFile: (rel) => tests.some((t) => t(rel, false)) || rel.split("/").slice(0, -1).some((_, i, a) => tests.some((t) => t(a.slice(0, i + 1).join("/"), true))),
  };
}
