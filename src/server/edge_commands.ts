// What a command call runs, read from the IR (2026-12-11, a second field review
// of the edge grammar: "git has a '?' on five lines, and most of its calls are
// `git status`"). A tool reached as a command names no URL, so its line read
// "encryption not known" even where the command never leaves the machine. Two
// facts settle it, and both are the program's own, never a guess:
//
//   - the command is LOCAL: a git subcommand that works on the repository on
//     disk, or any program asked only for its version or help. It crosses no
//     network and leaves the protection count, as a loopback call does;
//   - the program has one TRANSPORT: `gh` speaks to its host over https only.
//
// The safe side is "not known": a subcommand that is not in the list, one the
// code computes, and a program the box runs somewhere else with words that
// cannot be read (strayCommands) all keep the "?".

import { posArgs, splitArgs, type Item, type Node } from "./edge_url_read.ts";

/** git subcommands that work on the repository on disk. Left out because they
 *  can reach a remote: fetch, pull, push, clone, ls-remote, remote, submodule,
 *  archive, bundle, lfs, svn, p4, send-email, daemon, and any alias. */
const GIT_LOCAL = new Set(("add am apply bisect blame branch cat-file check-attr check-ignore checkout cherry cherry-pick clean commit "
  + "commit-tree config count-objects describe diff diff-files diff-index diff-tree for-each-ref format-patch fsck gc grep hash-object "
  + "init log ls-files ls-tree merge merge-base merge-file merge-tree mktree mv name-rev notes range-diff read-tree rebase reflog "
  + "reset restore rev-list rev-parse revert rm shortlog show show-branch show-ref sparse-checkout stash status switch symbolic-ref "
  + "tag update-index update-ref var verify-commit verify-tag whatchanged worktree write-tree").split(" "));
/** The ones that can reach a remote, for a command written as one string. */
const GIT_REMOTE = new Set("fetch pull push clone ls-remote remote submodule archive bundle lfs svn p4 send-email daemon".split(" "));
/** git options before the subcommand that take the next word as their value. */
const GIT_VALUE_OPTS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env"]);
/** Programs that speak one transport, whatever host they are set to. */
const ONE_TRANSPORT = new Map<string, { p: "tls"; say: string }>([
  ["gh", { p: "tls", say: "gh speaks to its GitHub host over https only" }],
]);

const LIT = /^[rRbBuU]?(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`$\\]*)`)$/;
const lit = (s: string): string | null => { const m = LIT.exec(s.trim()); return m ? m[1] ?? m[2] ?? m[3] ?? "" : null; };
/** A word of a command: its text, or null when the code computes it. */
type Word = string | null;
type Command = { words: Word[]; /** `*args` at the end: the name of the rest parameter */ rest?: string };

const isShell = (file: string) => /\.(sh|bash|zsh)$/.test(file) || /\.ya?ml$/.test(file);
const base = (w: string) => w.split("/").pop() ?? w;

/** The words of a list literal `["git", "-C", root, *args]`. */
function listWords(src: string): Command | null {
  const t = src.trim();
  if (!/^[[(]/.test(t)) return null;
  const words: Word[] = [];
  let rest: string | undefined;
  for (const p of splitArgs(`(${t.slice(1)}`.replace(/[\])]\s*$/, ")"))) {
    const star = /^(?:\*|\.\.\.)\s*([A-Za-z_$][\w$]*)$/.exec(p);
    if (star) { rest = star[1]; break; }
    words.push(/^(\*|\.\.\.)/.test(p) ? null : lit(p));
  }
  return { words, ...(rest ? { rest } : {}) };
}

/** The command `tool` a node runs: shell words, a list literal, or `("git", [...])`. */
function commandAt(file: string, n: Node, tool: string): Command | null {
  const args = posArgs(n);
  if (isShell(file)) {
    if (base(String(n.callTarget ?? n.funcName ?? "")) !== tool) return null;
    // a word the shell expands is computed; a quoted or bare one is its text
    return { words: [tool, ...args.map((a) => { const t = lit(a) ?? a; return /[$`]/.test(t) ? null : t; })] };
  }
  for (let i = 0; i < args.length; i++) {
    const list = listWords(args[i]);
    if (list && list.words[0] && base(list.words[0]) === tool) return list;
    if (i === 0 && lit(args[0]) && base(lit(args[0])!) === tool && args[1]) {
      const l = listWords(args[1]);
      if (l) return { ...l, words: [tool, ...l.words] };
    }
  }
  return null;
}

/** The words git is asked to run: its own options skipped. undefined: not read. */
function gitSub(words: Word[]): string | undefined {
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (w === null) return undefined;
    if (GIT_VALUE_OPTS.has(w)) { i++; continue; }
    if (w.startsWith("-")) continue;
    return w;
  }
  return undefined;
}

/** Why a command crosses no network, in words; null when it may. */
function localCommand(tool: string, c: Command): string | null {
  if (!c.rest && c.words.length === 2 && (c.words[1] === "--version" || c.words[1] === "--help")) return `${tool} ${c.words[1]}`;
  if (tool !== "git") return null;
  const sub = gitSub(c.words);
  return sub && GIT_LOCAL.has(sub) ? `git ${sub}` : null;
}

export interface CommandRead {
  /** the command, when its own words keep it on this machine ("git status") */
  local: string | null;
  /** its words are its callers' (`["git", *args]` in a helper): the scan of the files decides */
  asked?: boolean;
  /** the one transport the program speaks, or null */
  transport: { p: "tls"; say: string } | null;
}

/** What the command of one item says about the network. */
export function readCommand(it: Item, tool: string): CommandRead {
  const transport = ONE_TRANSPORT.get(tool) ?? null;
  for (const n of it.nodes) {
    const c = commandAt(it.file, n, tool);
    if (c) return { local: localCommand(tool, c), ...(c.rest ? { asked: true } : {}), transport };
  }
  return { local: null, transport };
}

// ── the rest of the files ───────────────────────────────────────────────
// A call site the parser filed under another name (`_run(["git", "fetch"])`) is
// not among the line's own, so "every call is local" is said only after the
// text of every file the box reaches was read for the same program. What is
// found is counted on the safe side: a command that cannot be read is named.

const COMMENT = /^\s*(#|\/\/|\*)/;
/** Shell text that names a program without running it: a message, a step's name, a package list, a look-up. */
const SAYS = /^\s*(?:-\s*)?(?:(?:echo|printf)\b|name:)[^;&|`$(]*$|\b(?:install|command -v|which|type|hash)\b[^;&|`(]*$|\bfor\s+\w+\s+in\b[^;]*$/;
/** Code that puts the string in a message: an error, a log line. */
const MESSAGE = /(?:\b(?:raise|throw|print|fail|die)\b|Error\(|\b(?:console|log|logger|logging)\.\w+\(|\bsys\.exit\()[^;]*$/;
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export interface Stray { at: string; says: string }
interface Helper { name: string; file: string; fixed: number }

const shown = (tool: string, words: Word[]) => `${tool} ${(tool === "git" ? gitSub(words) : words[1]) ?? "with words the code computes"}`;

/** The function a line of source is in: the nearest `def`/`function` above it, less indented. */
function helperAt(lines: string[], i: number, rest: string): { name: string; fixed: number } | null {
  const indent = /^\s*/.exec(lines[i])![0].length;
  for (let k = i; k >= 0; k--) {
    const m = /^(\s*)(?:export\s+)?(?:async\s+)?(?:def|function)\s+([A-Za-z_$][\w$]*)\s*\(/.exec(lines[k]);
    if (!m || (k !== i && m[1].length >= indent)) continue;
    const params = splitArgs(lines.slice(k, k + 12).join("\n").slice(m[0].length - 1));
    const at = params.findIndex((p) => new RegExp(`^(?:\\*|\\.\\.\\.)\\s*${esc(rest)}\\b`).test(p));
    return at < 0 ? null : { name: m[2], fixed: params.slice(0, at).filter((p) => p !== "self" && p !== "cls").length };
  }
  return null;
}

function shellStrays(file: string, lines: string[], tool: string, out: Stray[]): void {
  const re = new RegExp(`(?<![\\w.$-])${esc(tool)}(?=\\s)`, "g");
  lines.forEach((line, i) => {
    if (COMMENT.test(line)) return;
    for (const m of line.matchAll(re)) {
      if (SAYS.test(line.slice(0, m.index))) continue;
      // the words up to the end of this command; one the shell expands is computed
      const words = line.slice(m.index! + tool.length).split(/[;|&<>]/)[0].trim().split(/\s+/)
        .map((w) => (/[$`\\]/.test(w) ? null : w.replace(/^["']|["')]+$/g, "")));
      const c = { words: [tool, ...words] };
      if (!localCommand(tool, c)) out.push({ at: `${file}:${i + 1}`, says: shown(tool, c.words) });
    }
  });
}

function codeStrays(file: string, lines: string[], tool: string, out: Stray[], helpers: Helper[]): void {
  const quoted = new RegExp(`(["'\`])(?:[^"'\`\\s]*/)?${esc(tool)}\\1`, "g");
  const line1 = new RegExp(`["'\`](?:[^"'\`\\s]*/)?${esc(tool)}\\s+([^\\s"'\`]+)`, "g");
  lines.forEach((line, i) => {
    if (COMMENT.test(line)) return;
    const at = `${file}:${i + 1}`;
    for (const m of line.matchAll(quoted)) {
      const before = line.slice(0, m.index), after = `${line.slice(m.index! + m[0].length)}\n${lines.slice(i + 1, i + 12).join("\n")}`;
      if (/(^|[^=!<>])=\s*(?:[\w.]*which\(\s*)?$/.test(before)) { out.push({ at, says: `${tool}, named in a variable` }); continue; }
      const next = after.trimStart();
      if (/^\]\s*(\+|\.concat)/.test(next)) { out.push({ at, says: `${tool} with words the code computes` }); continue; }
      if (!next.startsWith(",")) continue;
      const tail = next.slice(1).trimStart();
      const c = listWords(tail.startsWith("[") ? tail : `[${tail}`);
      if (!c) continue;
      c.words.unshift(tool);
      if (c.rest && gitSub(c.words) === undefined && tool === "git") {
        const h = helperAt(lines, i, c.rest);
        if (h) { helpers.push({ ...h, file }); continue; }
      }
      if (!localCommand(tool, c)) out.push({ at, says: shown(tool, c.words) });
    }
    // a whole command in one string: prose names the tool too, so only a word that is one counts
    for (const m of line.matchAll(line1)) {
      if (MESSAGE.test(line.slice(0, m.index))) continue;
      const w = m[1].replace(/[^\w$-{}]+$/, "");
      if (/[{$]/.test(w) || (tool === "git" ? GIT_REMOTE.has(w) || w.startsWith("-") : /^-/.test(w) && !/^--(version|help)$/.test(w))) out.push({ at, says: `${tool} ${w}` });
    }
  });
}

/** Every command of `tool` in these files that is not proven to stay on this
 *  machine; null when a file could not be read, so nothing is proven. */
export function strayCommands(files: Iterable<string>, readLines: ((file: string) => string[] | null) | undefined, tool: string): Stray[] | null {
  if (!readLines) return null;
  const out: Stray[] = [], helpers: Helper[] = [], text = new Map<string, string[]>();
  for (const f of files) {
    const lines = readLines(f);
    if (!lines) return null;
    text.set(f, lines);
    if (isShell(f) || /^#!.*\b(ba|z)?sh\b/.test(lines[0] ?? "")) shellStrays(f, lines, tool, out);
    else codeStrays(f, lines, tool, out, helpers);
  }
  // what each helper is asked to run, wherever its name is called: its own file's helper first
  for (const name of new Set(helpers.map((h) => h.name))) {
    const re = new RegExp(`(?<!(?:def|function)\\s+)(?<![\\w$])${esc(name)}\\(`, "g");
    for (const [f, lines] of text) lines.forEach((line, i) => {
      if (COMMENT.test(line)) return;
      for (const m of line.matchAll(re)) {
        const h = helpers.find((x) => x.name === name && x.file === f) ?? helpers.find((x) => x.name === name)!;
        const given = splitArgs([line.slice(m.index! + name.length), ...lines.slice(i + 1, i + 12)].join("\n")).slice(h.fixed)
          .filter((a) => !/^\w+\s*=[^=]/.test(a));
        const words: Word[] = [tool, ...given.map(lit)];
        if (!localCommand(tool, { words })) out.push({ at: `${f}:${i + 1}`, says: `${shown(tool, words)}, through ${name}` });
      }
    });
  }
  return out;
}
