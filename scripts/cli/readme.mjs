// vg-readme Phase 1: `readme sync [--check] [--force] [<root>]`. Zero tokens,
// deterministic: the same tree gives the same files, and a second sync changes
// nothing.
//
// The top-level file is the root CLAUDE.md or AGENTS.md that carries the
// markers (`init --readme` adds them). With no markers, nothing is written and
// the command says so: it never guesses a position. Nested files take the same
// name, one per folder an architecture group governs; sync creates them, and
// never touches a file there that has no markers.
//
// Exit codes, sync and --check alike:
//   0  current (sync: written or already current)
//   1  --check only: stale; what changed is printed
//   2  refused: a hand edit inside a block (sync needs --force), markers in
//      both root files, a broken or repeated marker, or a usage error
//   3  no markers in the root CLAUDE.md or AGENTS.md: nothing to do
//   4  sync only: written, but the cap refused some content (named in the block)

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { readmeFacts } from "./readme_facts.mjs";
import { topUnits, nestedUnits, refusalNote, NO_GROUP_BODY } from "./readme_render.mjs";
import { BEGIN_PREFIX, EMPTY_BLOCK, bodyDiff, bytes, editedByHand, findBlock, fitUnits, formatDiff, hash16, renderBlock, splice } from "./readme_block.mjs";
import { projectIgnore } from "../../src/server/project_ignore.ts";

/** Codex's documented project_doc_max_bytes: past it Codex reads no further (bench/results/vg-readme-nested-loading.md). */
export const CAP_BYTES = 32768;
const FORMAT = 1;
export const NAMES = ["CLAUDE.md", "AGENTS.md"];
const SKIP_DIRS = new Set(["node_modules", "__pycache__", "dist", "build", "target", "venv"]);

const USAGE = `usage: readme sync [<root>] [--check] [--force] [--cap=<bytes>|--cap=none]
  writes what VibeGraph derives from the code and the stated rules between the
  vibegraph markers of the root CLAUDE.md or AGENTS.md (\`init --readme\` adds
  them), and one file of the same name in each folder an architecture group governs.
  --check  write nothing; exit 1 and print what changed when a file is stale
  --force  overwrite a block that was edited by hand
  --cap    the most bytes a file may hold (default ${CAP_BYTES}, what Codex reads);
           none for an agent that reads a file whole, such as Claude Code.
           --check needs the --cap the file was written with.`;

/** The root file that carries the markers. */
export function topFile(absRoot) {
  const carriers = [];
  for (const name of NAMES) {
    const p = join(absRoot, name);
    if (!existsSync(p)) continue;
    const text = readFileSync(p, "utf-8");
    const found = findBlock(text);
    if (found.state !== "absent") carriers.push({ name, path: p, text, found });
  }
  if (!carriers.length) return { error: 3, message: `no vibegraph markers in ${NAMES.join(" or ")} at ${absRoot}: nothing written. \`vibegraph init --readme\` adds them.` };
  if (carriers.length > 1) return { error: 2, message: `both ${NAMES.join(" and ")} carry vibegraph markers: keep them in one file` };
  const c = carriers[0];
  if (c.found.state !== "found") return { error: 2, message: `${c.name}: ${c.found.state === "multiple" ? "more than one vibegraph block" : c.found.reason}` };
  return c;
}

/** Nested files of `name` that carry markers, below the root (relative folder → path). */
function managedNested(absRoot, name) {
  const ignore = projectIgnore(absRoot);
  const out = new Map();
  const walk = (dir) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(dir, e.name);
      const rel = relative(absRoot, p).split("\\").join("/");
      if (e.isDirectory()) {
        if (e.name.startsWith(".") || SKIP_DIRS.has(e.name) || ignore.skipDir(rel)) continue;
        walk(p);
      } else if (e.name === name && dir !== absRoot) {
        const text = readFileSync(p, "utf-8");
        if (text.includes(BEGIN_PREFIX)) out.set(relative(absRoot, dir).split("\\").join("/"), p);
      }
    }
  };
  walk(absRoot);
  return out;
}

/**
 * `init --readme`: the empty marker pair, appended to the root file the project
 * already has (CLAUDE.md, else AGENTS.md; AGENTS.md is created when neither
 * exists). A file that already carries the markers is left as it is.
 */
export function addMarkers(absRoot) {
  for (const name of NAMES) {
    const p = join(absRoot, name);
    if (existsSync(p) && findBlock(readFileSync(p, "utf-8")).state !== "absent") return { path: p, state: "unchanged" };
  }
  const name = NAMES.find((n) => existsSync(join(absRoot, n))) ?? "AGENTS.md";
  const p = join(absRoot, name);
  const before = existsSync(p) ? readFileSync(p, "utf-8") : "";
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  const sep = !before ? "" : before.endsWith(`${eol}${eol}`) ? "" : before.endsWith(eol) ? eol : `${eol}${eol}`;
  writeFileSync(p, `${before}${sep}${EMPTY_BLOCK.replace(/\n/g, eol)}${eol}`);
  return { path: p, state: before ? "updated" : "created" };
}

/** One file's plan: what it holds now and what sync would write. */
function planFile({ path, rel, text, found, units, inputs, cap }) {
  const eol = found?.eol ?? "\n";
  const outside = found ? bytes(text) - bytes(text.slice(found.start, found.end)) : 0;
  const fit = fitUnits(units, { cap, outside, inputs, note: refusalNote(cap) });
  const block = renderBlock(fit.body, inputs, eol);
  const next = found ? splice(text, found, block) : `${block}\n`;
  const current = !!found && found.inputs === inputs && found.body === fit.body;
  return { path, rel, text, found, next, body: fit.body, refused: fit.refused, current, edited: !!found && editedByHand(found) };
}

export function runReadme(args) {
  if (args[0] !== "sync") return { text: `${USAGE}\n`, exitCode: args[0] === "--help" || args[0] === "-h" ? 0 : 2 };
  let root = ".", check = false, force = false, cap = CAP_BYTES;
  for (const a of args.slice(1)) {
    if (a === "--check") check = true;
    else if (a === "--force") force = true;
    else if (a.startsWith("--cap=")) {
      const v = a.slice("--cap=".length);
      cap = v === "none" ? Infinity : /^[1-9]\d*$/.test(v) ? Number(v) : NaN;
      if (Number.isNaN(cap)) return { text: `readme: --cap takes a whole number of bytes or none, not ${v}\n${USAGE}\n`, exitCode: 2 };
    }
    else if (a === "--help" || a === "-h") return { text: `${USAGE}\n`, exitCode: 0 };
    else if (a.startsWith("--")) return { text: `readme: unknown option ${a}\n${USAGE}\n`, exitCode: 2 };
    else root = a;
  }
  const absRoot = resolve(root);
  if (!existsSync(absRoot)) return { text: `readme: no such directory: ${absRoot}\n`, exitCode: 2 };
  const top = topFile(absRoot);
  if (top.error) return { text: `readme: ${top.message}\n`, exitCode: top.error };

  const facts = readmeFacts(absRoot);
  const name = top.name;

  // nested files: one a group folder; an existing file without markers is never touched
  const managed = managedNested(absRoot, name);
  const plans = [], skipped = [];
  const keep = new Map();
  for (const n of facts.nested) {
    const rel = `${n.dir}/${name}`;
    const p = join(absRoot, n.dir, name);
    const text = existsSync(p) ? readFileSync(p, "utf-8") : null;
    const found = text === null ? null : findBlock(text);
    if (found && found.state === "absent") { skipped.push(`${rel} exists without vibegraph markers; left as it is`); continue; }
    if (found && found.state !== "found") return { text: `readme: ${rel}: ${found.state === "multiple" ? "more than one vibegraph block" : found.reason}\n`, exitCode: 2 };
    keep.set(n.dir, rel);
    const inputs = hash16(JSON.stringify({ FORMAT, cap, name, nested: n }));
    plans.push(planFile({ path: p, rel, text: text ?? "", found, units: nestedUnits(n, { fileName: name }), inputs, cap }));
  }
  // folders whose group is gone: the file is deleted when it holds nothing else
  const gone = [];
  for (const [dir, p] of [...managed].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (keep.has(dir)) continue;
    const text = readFileSync(p, "utf-8");
    const found = findBlock(text);
    if (found.state !== "found") return { text: `readme: ${dir}/${name}: ${found.state === "multiple" ? "more than one vibegraph block" : found.reason}\n`, exitCode: 2 };
    const empty = !splice(text, found, "").trim();
    if (!empty && found.body === NO_GROUP_BODY && found.inputs === hash16(NO_GROUP_BODY)) continue; // already emptied
    gone.push({ rel: `${dir}/${name}`, path: p, text, found, empty });
  }

  const topInputs = hash16(JSON.stringify({ FORMAT, cap, name, facts: { ...facts, nested: facts.nested.map((n) => n.dir) }, keep: [...keep] }));
  plans.unshift(planFile({ path: top.path, rel: name, text: top.text, found: top.found,
    units: topUnits(facts, { fileName: name, nestedFile: (d) => keep.get(d) ?? null }), inputs: topInputs, cap }));

  const out = [];
  const edited = [...plans.filter((p) => p.edited), ...gone.filter((g) => editedByHand(g.found))];
  if (edited.length && !force) {
    for (const p of edited) {
      out.push(`${p.rel}: the block was edited by hand; sync will not overwrite it without --force.`);
      if (p.body !== undefined) out.push(`  what differs from what sync would write (code changes since the last sync are included):\n${formatDiff(bodyDiff(p.found.body, p.body), "    ")}`);
    }
    return { text: `${out.join("\n")}\n`, exitCode: 2 };
  }

  const stale = plans.filter((p) => !p.current);
  if (check) {
    for (const p of stale) {
      out.push(p.found ? `${p.rel}: stale` : `${p.rel}: missing (a group governs ${p.rel.slice(0, -name.length - 1)}/)`);
      const diff = formatDiff(bodyDiff(p.found?.body ?? "", p.body), "  ");
      if (diff) out.push(diff);
    }
    for (const g of gone) out.push(`${g.rel}: no group governs this folder now; sync would ${g.empty ? "delete the file" : "empty its block"}`);
    for (const s of skipped) out.push(s);
    if (!stale.length && !gone.length) out.push(`${name}: current${plans.length > 1 ? ` (and ${plans.length - 1} nested file${plans.length === 2 ? "" : "s"})` : ""}`);
    return { text: `${out.join("\n")}\n`, exitCode: stale.length || gone.length ? 1 : 0 };
  }

  for (const p of stale) {
    writeFileSync(p.path, p.next);
    out.push(`${p.rel}: ${p.found ? "updated" : "created"}`);
  }
  for (const g of gone) {
    if (g.empty) { rmSync(g.path); out.push(`${g.rel}: deleted (no group governs this folder now)`); continue; }
    writeFileSync(g.path, splice(g.text, g.found, renderBlock(NO_GROUP_BODY, hash16(NO_GROUP_BODY), g.found.eol)));
    out.push(`${g.rel}: block emptied (no group governs this folder now; the file holds other text)`);
  }
  for (const s of skipped) out.push(s);
  if (!stale.length && !gone.length) out.push(`${name}: already current; nothing written`);
  const refused = plans.filter((p) => p.refused.length);
  for (const p of refused) out.push(`${p.rel}: past the cap of ${cap} bytes, not included: ${p.refused.join(", ")}`);
  return { text: `${out.join("\n")}\n`, exitCode: refused.length ? 4 : 0 };
}
