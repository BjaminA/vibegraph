// The harvest reads the project, not its copies (2026-10-30, a field review:
// CLAUDE.md's rules came back from four archived copies of it, 424 candidates,
// because the prose walker ignored .vibegraphignore and de-duplicated only by
// exact file and quote).
//
//   - the prose walker skips what .vibegraphignore and git ignore name, as
//     every other walker does (project_ignore.ts);
//   - a sentence in a folder of old copies (historical_copies.ts, or a folder
//     named archive / attic / history / old) is narrative: it says what the
//     project was, so it is not a candidate;
//   - the same sentence in several files (ignoring case, spacing and the
//     punctuation around it) is one candidate, at its best-scored place, the
//     others listed as `alsoIn`.

import * as fs from "fs";
import * as path from "path";
import { projectIgnore } from "./project_ignore.ts";
import { historicalFolders, inHistorical } from "./historical_copies.ts";

const SKIP_DIRS = new Set(["node_modules", ".git", ".vibegraph", "dist", "build", "out", "target", "venv", ".venv", "__pycache__", "coverage", "vendor", ".next"]);
const SKIP_PROSE = /^(CHANGELOG|LICENSE|LICENCE|HISTORY|PLAN-HISTORY|CODE_OF_CONDUCT)[\w.-]*\.md$/i;

/** The prose files the harvest reads: top-level markdown, docs/, the agents' instruction files. */
export function walkProse(root: string): string[] {
  const out: string[] = [];
  const go = (dir: string, depth: number) => {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) go(full, depth + 1); continue; }
      if (!e.isFile() || !/\.md$/i.test(e.name) || SKIP_PROSE.test(e.name)) continue;
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (depth === 0 || /^(docs?|doc|wiki|\.claude)\//.test(rel) || /^(CLAUDE|AGENTS|README|CONTRIBUTING|ARCHITECTURE|OPERATIONS|RUNBOOK)[\w.-]*\.md$/i.test(e.name)) out.push(rel);
    }
  };
  go(root, 0);
  // the agents' own instruction files, wherever they sit
  for (const rel of [".claude/CLAUDE.md", "AGENTS.md", "CLAUDE.md"]) if (fs.existsSync(path.join(root, rel)) && !out.includes(rel)) out.push(rel);
  return [...new Set(out)];
}

const OLD_FOLDER = /(^|\/)_?(archive|archives|archived|attic|history|old)\//i;

/** The prose files the walker found, minus what the project ignores and its old copies. */
export function proseToRead(root: string, found: readonly string[], parsedFiles: readonly string[]): { files: string[]; skipped: number } {
  const ignore = projectIgnore(root);
  const old = historicalFolders(parsedFiles);
  const files = found.filter((f) => !ignore.skipFile(f) && !f.split("/").slice(0, -1).some((_, i, a) => ignore.skipDir(a.slice(0, i + 1).join("/")))
    && !OLD_FOLDER.test(f) && !inHistorical(f, old));
  return { files, skipped: found.length - files.length };
}

const sameSentence = (q: string) => q.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One candidate per sentence: the first of each (the list is best-first: a
 *  rule section before other prose), the others as `alsoIn` (`file:line`). */
export function collapseCopies<T extends { file: string; line?: number; quote: string }>(bestFirst: readonly T[]): Array<T & { alsoIn?: string[] }> {
  const by = new Map<string, T & { alsoIn?: string[] }>();
  for (const c of bestFirst) {
    const k = sameSentence(c.quote);
    const kept = by.get(k);
    if (!kept) { by.set(k, { ...c }); continue; }
    const at = c.line ? `${c.file}:${c.line}` : c.file;
    if (!(kept.file === c.file && kept.line === c.line) && !(kept.alsoIn ?? []).includes(at)) kept.alsoIn = [...(kept.alsoIn ?? []), at];
  }
  return [...by.values()];
}
