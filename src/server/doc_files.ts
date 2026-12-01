// The project's own documentation files (moved out of stack_classify.ts
// 2026-10-27 so the document trust check, doc_trust.ts, can read it without
// an import cycle). No project imports.
//
// 2026-11-03 (a field review on a Python research platform that keeps its rules
// in 54 governance documents under one code folder): not one reached the
// list, and the groups proposal and the Brief were drafted from 0 document
// lines. Two causes, both general:
//
//   * this walk had its OWN skip set, so generated reports under `logs/` —
//     git-ignored AND named in `.vibegraphignore` — spent 29 of the 80 slots
//     on reports nothing should read. The ignore set is now the source walk's,
//     passed in;
//   * the list was filled ALPHABETICALLY until the cap, so `logs/` came before
//     the code folder holding the rules, and the cap fell inside the generated
//     files. A cap is a budget, and a budget is spent on the best evidence
//     first: the documents are RANKED (the root's own, the names a project states itself in, what sits
//     in a documentation folder, then the shallower and the more recently
//     written), and only then cut to the cap.

import * as fs from "fs";
import * as path from "path";

const DOC_SKIP = new Set(["node_modules", ".git", ".next", "build", "dist", "out", "target", ".vibegraph", "venv", ".venv", "__pycache__"]);

/** What the project says not to read, as `src/server/project_ignore.ts` reads
 *  it — taken structurally, so this file still imports nothing of the project.
 *  Paths are project-relative and posix, as that module's are. */
export interface DocIgnore { skipDir(rel: string): boolean; skipFile(rel: string): boolean }

/** Entries read while looking for documents, so that a documentation-heavy
 *  tree — or a folder of generated reports — cannot make this a crawl either. */
const SCAN_ENTRIES = 20_000;

/** The names a project states itself in, at any depth. */
const WELL_KNOWN = /^(readme|claude|agents?|architecture|contributing|design|handover|onboarding|operations|overview|roadmap|spec|adr|rfc)\b/i;

/** A folder whose purpose is documentation. */
const DOC_DIRS = new Set(["docs", "doc", "documentation", ".claude"]);

interface Candidate { abs: string; rel: string; depth: number; name: string; inDocDir: boolean; mtime: number }

/** Highest evidence value first. */
function rank(a: Candidate, b: Candidate): number {
  const tier = (c: Candidate): number =>
    c.depth === 0 ? 0 : WELL_KNOWN.test(c.name) ? 1 : c.inDocDir ? 2 : 3;
  return tier(a) - tier(b) || a.depth - b.depth || b.mtime - a.mtime || a.rel.localeCompare(b.rel);
}

/** Markdown at the root and up to two directories down (a monorepo keeps a
 *  CLAUDE.md per package), ranked by evidence value and capped so a
 *  documentation-heavy tree cannot make this a crawl. */
export function docFiles(root: string, opts: { maxFiles?: number; depth?: number; ig?: DocIgnore } = {}): string[] {
  const max = opts.maxFiles ?? 120;
  const depth = opts.depth ?? 2;
  const ig = opts.ig;
  const found: Candidate[] = [];
  let entries = SCAN_ENTRIES;
  const relOf = (abs: string): string => path.relative(root, abs).split(path.sep).join("/");
  const walk = (dir: string, d: number): void => {
    let list: fs.Dirent[];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of list) {
      if (entries-- <= 0) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (d >= depth || DOC_SKIP.has(e.name) || ig?.skipDir(relOf(full))) continue;
        if (!e.name.startsWith(".") || DOC_DIRS.has(e.name)) walk(full, d + 1);
      } else if (e.isFile() && /\.(md|mdx|txt|rst)$/i.test(e.name)) {
        const rel = relOf(full);
        if (ig?.skipFile(rel)) continue;
        let mtime = 0;
        try { mtime = fs.statSync(full).mtimeMs; } catch { /* unreadable: it ranks last on recency */ }
        found.push({ abs: full, rel, depth: d, name: e.name, inDocDir: DOC_DIRS.has(path.basename(dir)), mtime });
      }
    }
  };
  walk(root, 0);
  return found.sort(rank).slice(0, max).map((c) => c.abs);
}
