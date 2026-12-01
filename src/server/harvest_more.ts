// Three more places the rule harvest reads (2026-11-12, bench h014). On hono,
// 24 of the 37 rules its maintainers hold sat in places the harvest never
// read (comments inside a function body, on a type or an option, a pull
// request template under .github/), and 5 more only in commit messages. A
// measured distribution had already said so: 47% of 262 real invariants in
// four repositories are written in code comments (bench/outside/invariants/
// SUMMARY.md). The harvest read a file's leading comment and the comment
// above a function, and nothing else in the code.
//
// Each reader returns paragraphs; rule_harvest.ts splits them into sentences
// and scores them as it scores the rest:
//   - every comment in a parsed source file that is not its header or a
//     function's docstring (both read already): full-line comments grouped
//     into paragraphs, a trailing comment on its own. Anchored to the
//     function it sits in, and its file;
//   - markdown under .github/ (templates, contributing guides);
//   - commit messages, newest first, merges left out, anchored to the parsed
//     files each commit touched. Cited as `git:<sha>`, line N of the message.
// Review comments live on the forge, not in the tree: not read.

import { execFileSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

export interface MorePara {
  file: string;
  where: "comment" | "commit" | "prose";
  under?: string;
  /** what the paragraph sits in: its function and file, or the files a commit touched */
  self: Array<{ kind: "file" | "function"; id: string }>;
  lines: Array<{ text: string; line: number }>;
}

interface FnNode { type?: string; name?: string; line?: number; endLine?: number; decoratorLine?: number }

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Where a comment starts on a line, outside a string, or -1. Quotes are
 *  counted, not parsed: a `//` or `#` after an odd number of quotes is inside one. */
function commentAt(line: string, marker: string): number {
  let i = line.indexOf(marker);
  while (i >= 0) {
    const before = line.slice(0, i);
    const odd = (q: string) => (before.split(q).length - 1) % 2 === 1;
    if (!odd('"') && !odd("'") && !odd("`") && !(marker === "//" && before.endsWith(":"))) return i;
    i = line.indexOf(marker, i + 1);
  }
  return -1;
}

const LINE_MARKER: Record<string, string> = { python: "#", bash: "#", sql: "--" };

/** Comment paragraphs of one file, with the line each text sits on. */
export function commentParagraphs(src: string, language: string | undefined): Array<Array<{ text: string; line: number }>> {
  const lines = src.split(/\r?\n/);
  const marker = LINE_MARKER[language ?? ""] ?? "//";
  const blocky = !(language && LINE_MARKER[language]);
  const out: Array<Array<{ text: string; line: number }>> = [];
  let para: Array<{ text: string; line: number }> = [];
  const flush = () => { if (para.length) out.push(para); para = []; };
  let inBlock = false;
  lines.forEach((raw, i) => {
    const n = i + 1;
    if (blocky && (inBlock || /^\s*\/\*/.test(raw))) {
      const t = norm(raw.replace(/^\s*\/\*+/, "").replace(/\*+\/.*$/, "").replace(/^\s*\*\s?/, ""));
      if (t) para.push({ text: t, line: n });
      inBlock = !/\*\//.test(raw);
      if (!inBlock) flush();
      return;
    }
    const at = commentAt(raw, marker);
    if (at < 0 || (n === 1 && raw.startsWith("#!"))) { flush(); return; }
    const t = norm(raw.slice(at + marker.length).replace(/^[-/#*]+/, ""));
    if (raw.slice(0, at).trim()) { flush(); if (t) out.push([{ text: t, line: n }]); return; } // a trailing comment is its own paragraph
    if (t) para.push({ text: t, line: n }); else flush();
  });
  flush();
  return out;
}

/** Comments that are not the header (`skip`) nor a function's docstring, each with the function it sits in. */
export function codeComments(file: string, src: string, language: string | undefined, nodes: readonly FnNode[], skip: ReadonlySet<number>): MorePara[] {
  const fns = nodes.filter((n) => n.type === "function_def" && n.name && typeof n.line === "number");
  const starts = new Set(fns.flatMap((f) => [f.line!, f.decoratorLine ?? f.line!]));
  const out: MorePara[] = [];
  for (const p of commentParagraphs(src, language)) {
    if (p.some((l) => skip.has(l.line))) continue;
    const last = p[p.length - 1].line;
    if (language !== "python" && (starts.has(last + 1) || starts.has(last + 2))) continue; // the docstring of the function below: read already
    const inside = fns.filter((f) => f.line! <= p[0].line && (f.endLine ?? f.line!) >= last).sort((a, b) => b.line! - a.line!)[0];
    out.push({
      file, where: "comment", ...(inside ? { under: `${inside.name}()` } : {}), lines: p,
      self: [...(inside ? [{ kind: "function" as const, id: inside.name! }] : []), { kind: "file", id: file }],
    });
  }
  return out;
}

/** Markdown under .github/ (the prose walker skips dot-folders). */
export function githubProse(root: string): string[] {
  const out: string[] = [];
  const go = (dir: string, depth: number) => {
    if (depth > 3) return;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) go(full, depth + 1);
      else if (e.isFile() && /\.md$/i.test(e.name)) out.push(path.relative(root, full).split(path.sep).join("/"));
    }
  };
  go(path.join(root, ".github"), 0);
  return out;
}

export const COMMITS_READ = 3000;

/** Commit messages, newest first, merges left out; each anchored to the parsed files it touched (at most three). */
export function commitParagraphs(root: string, parsed: ReadonlySet<string>, max = COMMITS_READ): MorePara[] {
  let raw: string;
  try {
    // only commits that touched this root's files, named relative to it: a project in a folder of a larger
    // repository reads its own history, not the whole repository's (found on a fixture inside this one)
    raw = execFileSync("git", ["-C", root, "log", "--no-merges", `-n${max}`, "--format=%x1e%H%x1f%B%x1f", "--name-only", "--relative", "--", "."],
      { encoding: "utf-8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch { return []; } // not a repository, or no history: nothing to read
  const out: MorePara[] = [];
  for (const rec of raw.split("\x1e")) {
    const [sha, body, names] = rec.split("\x1f");
    if (!sha || !body) continue;
    const touched = (names ?? "").split("\n").map((s) => s.trim()).filter((f) => parsed.has(f)).slice(0, 3);
    // the subject and each body paragraph apart (a subject has no full stop to end it)
    let para: Array<{ text: string; line: number }> = [];
    const flush = () => {
      if (para.length) out.push({ file: `git:${sha.trim().slice(0, 12)}`, where: "commit", lines: para, self: touched.map((id) => ({ kind: "file" as const, id })) });
      para = [];
    };
    body.split("\n").forEach((t, i) => {
      const text = norm(t);
      if (!text || /^(co-authored-by|signed-off-by|reviewed-by):/i.test(text)) flush();
      else para.push({ text, line: i + 1 });
    });
    flush();
  }
  return out;
}
