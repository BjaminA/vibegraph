// THE PROJECT'S DATA AND CACHE FOLDERS (2026-10-27, Ben: "include the data and
// cache structure in the file view … the node could state the structure in a
// diagram"). The Files panel listed parsed source only, so a project's data,
// caches and assets were nowhere; the architecture map's file stores
// (arch_stores.ts) named a folder and showed nothing inside it.
//
// One walk, read on demand (never part of a derived pass): every folder that
// holds NO parsed source file anywhere beneath it is a data folder, taken at
// its top; a code folder is walked on to find data folders inside it
// (`api/static/`, `worker/cache/`). Each is summed (files, bytes, the kinds
// of file by extension) with its sub-folders as a tree; a folder of a dozen
// files or fewer lists them. Names and sizes only: nothing is opened, nothing
// leaves the machine, and a symlink is never followed.
//
// Left out, said: tool and build folders beside code (node_modules, .git,
// .venv, __pycache__, dist, build…, .vibegraph; inside a data folder only the
// tool ones, so a cache's `out/` stays), and a data file sitting beside code
// (a config or a fixture there is part of the code's folder). Bounded: past
// MAX_ENTRIES the walk stops and the folders it was in say "partly counted".

import * as fs from "node:fs";
import * as path from "node:path";

export interface DataFile { name: string; bytes: number }
export interface DataDir {
  /** project-relative, "/"-separated */
  path: string;
  name: string;
  /** every file beneath it, and their bytes */
  files: number;
  bytes: number;
  /** the commonest kinds of file beneath it */
  exts: Array<{ ext: string; n: number }>;
  /** its sub-folders, largest first, and how many more were not kept */
  dirs: DataDir[];
  moreDirs: number;
  /** its own files when there are a dozen or fewer; else only counted */
  list: DataFile[];
  ownFiles: number;
  /** the walk stopped inside it (MAX_ENTRIES) */
  partly?: boolean;
}
export interface DataLayout { roots: DataDir[]; truncated: boolean; leftOut: string[] }

export const LEFT_OUT = ["node_modules", ".git", ".vibegraph", ".venv", "venv", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".tox", ".next", ".nuxt", "dist", "build", "out", "target", "coverage", "vendor", ".idea", ".vscode", "site-packages", ".pydeps"];
const SKIP = new Set(LEFT_OUT);
/** inside a data folder only tool folders are left out: a cache's `out/` is data */
const SKIP_INSIDE = new Set(["node_modules", ".git", ".vibegraph", ".venv", "venv", "__pycache__", "site-packages", ".pydeps"]);
const LIST_UP_TO = 12;
const DIRS_UP_TO = 30;
const MAX_ENTRIES = 40_000;
const MAX_DIRS_SENT = 600;
const MAX_DEPTH = 10;

const extOf = (name: string) => { const i = name.lastIndexOf("."); return i > 0 ? name.slice(i + 1).toLowerCase() : "(none)"; };

/** Every data folder in the project, as a tree. `sourceFiles`: the parsed files, project-relative. */
export function scanDataLayout(root: string, sourceFiles: Iterable<string>, opts: { maxEntries?: number } = {}): DataLayout {
  const maxEntries = opts.maxEntries ?? MAX_ENTRIES;
  const codeDirs = new Set<string>([""]);
  for (const f of sourceFiles) {
    const parts = f.split("/");
    for (let i = 1; i < parts.length; i++) codeDirs.add(parts.slice(0, i).join("/"));
  }
  let entries = 0;
  let sent = 0;
  let truncated = false;

  const summarise = (abs: string, rel: string, depth: number): DataDir => {
    const d: DataDir = { path: rel, name: path.basename(rel), files: 0, bytes: 0, exts: [], dirs: [], moreDirs: 0, list: [], ownFiles: 0 };
    sent++;
    let items: fs.Dirent[] = [];
    try { items = fs.readdirSync(abs, { withFileTypes: true }); } catch { return d; }
    const exts = new Map<string, number>();
    const own: DataFile[] = [];
    const subs: DataDir[] = [];
    for (const it of items.sort((a, b) => a.name.localeCompare(b.name))) {
      if (++entries > maxEntries) { truncated = true; d.partly = true; break; }
      if (it.isSymbolicLink()) continue;
      const childAbs = path.join(abs, it.name);
      if (it.isDirectory()) {
        if (SKIP_INSIDE.has(it.name) || depth >= MAX_DEPTH) continue;
        const sub = summarise(childAbs, `${rel}/${it.name}`, depth + 1);
        d.files += sub.files; d.bytes += sub.bytes;
        for (const e of sub.exts) exts.set(e.ext, (exts.get(e.ext) ?? 0) + e.n);
        if (sub.partly) d.partly = true;
        subs.push(sub);
      } else if (it.isFile()) {
        let bytes = 0;
        try { bytes = fs.statSync(childAbs).size; } catch { bytes = 0; }
        own.push({ name: it.name, bytes });
        d.files++; d.bytes += bytes;
        exts.set(extOf(it.name), (exts.get(extOf(it.name)) ?? 0) + 1);
      }
    }
    d.ownFiles = own.length;
    if (own.length <= LIST_UP_TO) d.list = own;
    d.exts = [...exts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([ext, n]) => ({ ext, n }));
    subs.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
    // what is sent is bounded too: the largest folders are kept, the rest counted
    const room = Math.max(0, Math.min(DIRS_UP_TO, MAX_DIRS_SENT - sent));
    d.dirs = subs.slice(0, room);
    d.moreDirs = subs.length - d.dirs.length;
    return d;
  };

  const roots: DataDir[] = [];
  const walkCode = (abs: string, rel: string, depth: number) => {
    let items: fs.Dirent[] = [];
    try { items = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    for (const it of items.sort((a, b) => a.name.localeCompare(b.name))) {
      if (truncated) return;
      if (!it.isDirectory() || it.isSymbolicLink() || SKIP.has(it.name)) continue;
      const childRel = rel ? `${rel}/${it.name}` : it.name;
      const childAbs = path.join(abs, it.name);
      if (codeDirs.has(childRel)) { if (depth < MAX_DEPTH) walkCode(childAbs, childRel, depth + 1); }
      else roots.push(summarise(childAbs, childRel, depth + 1));
    }
  };
  walkCode(root, "", 0);
  return { roots, truncated, leftOut: LEFT_OUT };
}

let memo: { root: string; key: string; at: number; layout: DataLayout } | null = null;
/** The layout, read again at most every `freshMs` (the page asks on each re-derive). */
export function dataLayoutNow(root: string, sourceFiles: string[], freshMs = 10_000, now = Date.now()): DataLayout {
  const key = sourceFiles.length + ":" + sourceFiles.slice(0, 50).join("|");
  if (memo && memo.root === root && memo.key === key && now - memo.at < freshMs) return memo.layout;
  const layout = scanDataLayout(root, sourceFiles);
  memo = { root, key, at: now, layout };
  return layout;
}
