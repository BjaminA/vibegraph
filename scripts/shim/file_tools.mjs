/**
 * Read-only file tools for a model behind a shim (2026-12-21).
 *
 * `claude -p --allowedTools Read,Glob,Grep` lets a drafting job open the
 * files its prompt names. A routed model had no such tools, so it answered
 * from the prompt alone. These are the same three, by the same names, for a
 * shim: offered ONLY when `--allowedTools` names them, never when
 * `--disallowedTools` does, and never anything that writes or runs.
 *
 * Floors, held here and nowhere else:
 *   - a path is resolved through symlinks and must stay inside the folder the
 *     shim was started in (the project); anything else is refused
 *   - `.env` and `.env.*` are never read, listed or searched (secrets)
 *   - `.git`, `node_modules` and VibeGraph's own caches are not walked
 *   - one result is capped (CAP characters); a file over MAX_FILE is refused
 *     for search and read in part
 */

import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

export const FILE_TOOL_NAMES = ["Read", "Glob", "Grep"];

const CAP = 40_000;
const MAX_FILE = 2 * 1024 * 1024;
const MAX_WALK = 20_000;
const SKIP_DIRS = new Set([".git", "node_modules", ".pydeps", "__pycache__", ".venv", "dist", "build", ".next"]);
const secret = (name) => /^\.env(\..*)?$/i.test(name);

const DEFS = {
  Read: {
    description: "Read a text file of the project. Lines are numbered. `offset` (first line, from 1) and `limit` (line count) read a part.",
    parameters: { type: "object", properties: { file_path: { type: "string" }, offset: { type: "integer" }, limit: { type: "integer" } }, required: ["file_path"] },
  },
  Glob: {
    description: "List the project's files matching a glob (`**/*.ts`, `src/*.py`). `path` narrows it to a folder.",
    parameters: { type: "object", properties: { pattern: { type: "string" }, path: { type: "string" } }, required: ["pattern"] },
  },
  Grep: {
    description: "Search the project's text files for a regular expression. Returns `file:line: text`. `path` narrows to a file or folder, `glob` to matching file names.",
    parameters: { type: "object", properties: { pattern: { type: "string" }, path: { type: "string" }, glob: { type: "string" } }, required: ["pattern"] },
  },
};

/** The names to offer: in `--allowedTools`, not in `--disallowedTools`. */
export function fileToolsFor(flags) {
  const list = (v) => (typeof v === "string" ? v.split(/[,\s]+/).filter(Boolean) : []);
  const allowed = list(flags["--allowedTools"]);
  const denied = new Set(list(flags["--disallowedTools"]));
  return FILE_TOOL_NAMES.filter((n) => allowed.includes(n) && !denied.has(n)).map((name) => ({ name, ...DEFS[name] }));
}

/** `p` as a real path inside `root`, or an Error saying why not. */
export function confined(root, p) {
  if (typeof p !== "string" || !p) throw new Error("a path is required");
  const abs = isAbsolute(p) ? p : resolve(root, p);
  let real;
  try { real = realpathSync(abs); } catch { throw new Error(`no such file or folder: ${p}`); }
  const rel = relative(root, real);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`outside the project, not read: ${p}`);
  if (rel.split(sep).some(secret)) throw new Error(`a secrets file, not read: ${p}`);
  return real;
}

function walk(root, start) {
  const out = [];
  const stack = [start];
  while (stack.length && out.length < MAX_WALK) {
    const dir = stack.pop();
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (secret(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) stack.push(full); }
      else if (e.isFile()) out.push(relative(root, full).split(sep).join("/"));
    }
  }
  return out.sort();
}

/** A glob as a regular expression over a `/`-separated relative path. */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") { re += glob[i + 2] === "/" ? "(?:.*/)?" : ".*"; i += glob[i + 2] === "/" ? 2 : 1; }
    else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "{") { const end = glob.indexOf("}", i); if (end < 0) { re += "\\{"; } else { re += `(?:${glob.slice(i + 1, end).split(",").map((s) => s.replace(/[.+^$()|[\]\\]/g, "\\$&")).join("|")})`; i = end; } }
    else re += c.replace(/[.+^$()|[\]\\}]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

const cut = (text) => (text.length > CAP ? `${text.slice(0, CAP)}\n[cut at ${CAP} characters: narrow the request]` : text);
const binary = (buf) => buf.subarray(0, 4096).includes(0);

function read(root, args) {
  const file = confined(root, args.file_path ?? args.path);
  if (!statSync(file).isFile()) throw new Error(`not a file: ${args.file_path ?? args.path}`);
  const buf = readFileSync(file);
  if (binary(buf)) throw new Error("a binary file, not read");
  const lines = buf.toString("utf-8").split("\n");
  const from = Math.max(1, Number(args.offset) || 1);
  const count = Math.max(1, Number(args.limit) || 2000);
  const part = lines.slice(from - 1, from - 1 + count).map((l, i) => `${String(from + i).padStart(6)}\t${l}`).join("\n");
  const more = from - 1 + count < lines.length ? `\n[${lines.length} lines in all: pass offset to read on]` : "";
  return cut(part + more) || "(empty file)";
}

function glob(root, args) {
  const base = args.path ? confined(root, args.path) : root;
  const pattern = String(args.pattern ?? "");
  if (!pattern) throw new Error("a pattern is required");
  const re = globToRegExp(pattern.includes("/") ? pattern : `**/${pattern}`);
  const prefix = relative(root, base).split(sep).join("/");
  const hits = walk(root, base).filter((f) => re.test(prefix && !pattern.startsWith(prefix) ? f.slice(prefix.length + 1) : f));
  return hits.length ? cut(hits.join("\n")) : "(no file matches)";
}

function grep(root, args) {
  let re;
  try { re = new RegExp(String(args.pattern ?? "")); } catch (e) { throw new Error(`not a regular expression: ${e.message}`); }
  if (!args.pattern) throw new Error("a pattern is required");
  const base = args.path ? confined(root, args.path) : root;
  const files = statSync(base).isFile() ? [relative(root, base).split(sep).join("/")] : walk(root, base);
  const named = args.glob ? globToRegExp(String(args.glob).includes("/") ? String(args.glob) : `**/${args.glob}`) : null;
  const out = [];
  let size = 0;
  for (const f of files) {
    if (named && !named.test(f)) continue;
    const full = join(root, f);
    let buf;
    try { if (statSync(full).size > MAX_FILE) continue; buf = readFileSync(full); } catch { continue; }
    if (binary(buf)) continue;
    const lines = buf.toString("utf-8").split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(lines[i])) continue;
      const row = `${f}:${i + 1}: ${lines[i].slice(0, 300)}`;
      out.push(row); size += row.length + 1;
      if (size > CAP) return `${out.join("\n")}\n[cut at ${CAP} characters: narrow the pattern or the path]`;
    }
  }
  return out.length ? out.join("\n") : "(no line matches)";
}

const RUN = { Read: read, Glob: glob, Grep: grep };

/** Run one file tool in `cwd`. Never throws: a refusal is the result's text. */
export function callFileTool(name, args, cwd = process.cwd()) {
  let root;
  try { root = realpathSync(cwd); } catch (e) { return { text: `the project folder cannot be read: ${e.message}`, isError: true }; }
  try { return { text: RUN[name](root, args && typeof args === "object" ? args : {}), isError: false }; }
  catch (e) { return { text: `${name} ${basename(String(args?.file_path ?? args?.path ?? ""))}: ${e?.message ?? e}`.replace("  ", " "), isError: true }; }
}
