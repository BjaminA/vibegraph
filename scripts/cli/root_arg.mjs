// THE ROOT A PRINTED COMMAND RUNS AGAINST (2026-11-04, a field review: the
// prompt hook, installed for a project, fired in a session whose shell sat in
// the folder above it, and printed `vibegraph-knowledge brief <id>`; run from
// that shell, `brief` read the folder above, where every id carries one more
// leading folder, and refused the id the hook had just given).
//
// Every id and path a hook prints is spelled from the hook's root. Two halves:
//   takeRootFlag   `--root <dir>` on ANY command runs it as if from <dir>
//                  (main.mjs: stripped before the command parses its
//                  arguments, then the process works in <dir>), so a
//                  command's default root, its root-relative paths and the
//                  ids it is given all mean what they meant to the hook;
//   rootCommands   when the session's working directory is not the hook's
//                  root, every command a hook prints gains `--root <the root,
//                  spelled from that directory>`. Nothing changes when the two
//                  agree, which is the common case.

import { existsSync, statSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { cliPath } from "./winpath.mjs";

/** `--root <dir>` / `--root=<dir>` before any `--` (what follows `--` is a
 *  program's own arguments, `trace run -- …`): the rest of the arguments and
 *  the directory, or an error naming what is not a directory. */
export function takeRootFlag(args) {
  const end = args.indexOf("--");
  const head = end < 0 ? args : args.slice(0, end), tail = end < 0 ? [] : args.slice(end);
  const at = head.findIndex((a) => a === "--root" || a.startsWith("--root="));
  if (at < 0) return { rest: args, dir: null };
  const value = head[at] === "--root" ? head[at + 1] : head[at].slice("--root=".length);
  if (!value || value.startsWith("--")) return { rest: args, dir: null, error: "--root needs a folder" };
  const dir = resolve(cliPath(value));
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { rest: args, dir: null, error: `--root ${value}: ${dir} is not a directory` };
  const rest = [...head.slice(0, at), ...head.slice(at + (head[at] === "--root" ? 2 : 1)), ...tail];
  return { rest, dir };
}

// main.mjs strips the flag and works in <dir>, so a command that prints itself
// again has lost it: the printed line must hand it back or it reads the shell's
// folder. Set once, by main.mjs (2026-11-05: 0.55.1 dropped it from "re-read it
// without spending", and test:plan-direction said so).
let given = null;
export const rememberRoot = (dir) => { given = dir; };
/** `--root <dir> ` when one was given, for a printed command; else nothing. */
export const givenRootFlag = () => (given ? `--root ${quoted(given)} ` : "");

const under = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);
const SAFE = /^[\w@%+=:,./-]+$/;
const quoted = (p) => (SAFE.test(p) ? p : `'${p.replace(/'/g, "'\\''")}'`);

/** The root as a `--root` value from the session's working directory, or
 *  null when they agree: the short form when one holds the other, else the
 *  root itself. Quoted when the shell would split it. */
export function rootArg(absRoot, cwd) {
  if (typeof cwd !== "string" || !cwd) return null;
  const from = resolve(cwd);
  if (from === absRoot) return null;
  const spelled = under(absRoot, from) || under(from, absRoot) ? relative(from, absRoot).split(sep).join("/") : absRoot;
  return spelled ? quoted(spelled) : null;
}

// a command a hook prints is always in backticks; the name in any of its spellings
const COMMAND_SPAN = /`((?:vibegraph-knowledge|vibegraph|vgk) [a-z][^`\n]*)`/g;

/** Each printed command with `--root <arg>` added, unless it has one or hands arguments on (`--`). */
export function withRootArg(text, arg) {
  return text.replace(COMMAND_SPAN, (all, cmd) => (/(^| )--( |$)|--root\b/.test(cmd) ? all : `\`${cmd} --root ${arg}\``));
}

/** A hook's result with every printed command runnable from the session's directory. */
export function rootCommands(out, absRoot, cwd) {
  const arg = rootArg(absRoot, cwd);
  if (!arg || !out) return out;
  const map = (v) => (typeof v === "string" ? withRootArg(v, arg)
    : Array.isArray(v) ? v.map(map)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, map(x)])) : v);
  return map(out);
}
