// Does the partition hold still? Four disturbances of one project: its facts in
// another order, a folder renamed, an unrelated file added, and one call added
// between two components. The measure is the share of unit pairs whose relation
// changed (together, or not together), over the units present both times: 0 is
// the same partition, whatever the groups are called.

import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { derive, parseProject, shuffleEnvelope } from "./pipeline.mjs";
import { candidateViews, factsFor } from "./methods1b.mjs";

export const NEW_METHODS = ["simple", "leiden"];

/** Entry points and files → their groups, under the names `rename` gives them. */
export function placementsOf(view, rename = (id) => id) {
  const out = new Map();
  for (const [kind, rec] of Object.entries(view.placements)) for (const [u, gs] of Object.entries(rec)) out.set(`${kind} ${rename(u)}`, gs);
  return out;
}

/** Pairs whose relation changed, over the units both runs hold. */
export function partitionChange(a, b) {
  const units = [...a.keys()].filter((u) => b.has(u)).sort();
  const together = (m, x, y) => m.get(x).some((g) => m.get(y).includes(g));
  let pairs = 0, changed = 0;
  for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
    pairs++;
    if (together(a, units[i], units[j]) !== together(b, units[i], units[j])) changed++;
  }
  return { units: units.length, pairs, changed, share: pairs ? Number((changed / pairs).toFixed(4)) : null };
}

const compare = (base, now, rename) => Object.fromEntries(NEW_METHODS.map((m) => [m, {
  ...partitionChange(placementsOf(base[m], rename), placementsOf(now[m])),
  sameComponentIds: JSON.stringify(base[m].components.map((c) => c.id)) === JSON.stringify(now[m].components.map((c) => c.id)),
}]));

function viewsAt(root) {
  const parsed = parseProject(root);
  return candidateViews(factsFor(parsed, derive(parsed.envelope, root), root));
}

export function shuffleRuns(parsed, root, base, seeds) {
  return seeds.map((seed) => {
    const envelope = shuffleEnvelope(parsed.envelope, seed);
    const now = candidateViews(factsFor({ ...parsed, envelope }, derive(envelope, root), root));
    return { seed, ...Object.fromEntries(NEW_METHODS.map((m) => [m, { identical: JSON.stringify(now[m]) === JSON.stringify(base[m]) }])) };
  });
}

// the parsers' own names for the files they read
const CODE = /\.(ts|py)$/;

/** The first folder (in name order) one below the top that holds code, renamed
 *  on disk with every import that spells it. */
function renameFolder(root, files) {
  const dirs = [...new Set(files.filter((f) => f.split("/").length > 2).map((f) => f.split("/").slice(0, 2).join("/")))].sort();
  const from = dirs.find((d) => files.some((f) => f.startsWith(`${d}/`) && CODE.test(f)));
  if (!from) return null;
  const [top, name] = from.split("/"), fresh = "moved_here";
  renameSync(join(root, from), join(root, top, fresh));
  // a path segment inside an import, and nothing else: `./invoices/`, `museum.store.`
  const spelled = new RegExp(`((?:from|import)\\b[^\\n]*?[./"'\\s])${name}(?=[/."'\\s])`, "g");
  const visit = (dir) => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const p = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) visit(p);
      else if (CODE.test(p) || p.endsWith(".vue")) {
        const text = readFileSync(join(root, p), "utf-8"), now = text.replace(spelled, `$1${fresh}`);
        if (now !== text) writeFileSync(join(root, p), now);
      }
    }
  };
  visit("");
  return { from, to: `${top}/${fresh}`, rename: (id) => (id.startsWith(`${from}/`) ? `${top}/${fresh}/${id.slice(from.length + 1)}` : id) };
}

/** Two components' plain functions in the same language, and a call written
 *  between them. The first pair in id order, so the choice is the same run to run. */
function addCall(root, view) {
  const plain = view.components.map((c) => ({ id: c.id, at: c.modules.flatMap((m) => m.symbols.map((s) => ({ file: m.file, symbol: s.slice(m.file.length + 1) }))).filter((x) => CODE.test(x.file) && /^[A-Za-z_]\w*$/.test(x.symbol)) })).filter((c) => c.at.length);
  for (const a of plain) for (const b of plain) {
    if (a.id === b.id) continue;
    for (const x of a.at) for (const y of b.at) {
      const ext = x.file.split(".").pop();
      if (ext !== y.file.split(".").pop() || x.file === y.file || !exported(root, y)) continue;
      const text = readFileSync(join(root, x.file), "utf-8");
      const up = "../".repeat(x.file.split("/").length - 1) || "./";
      const add = ext === "py"
        ? { head: `from ${y.file.slice(0, -3).replaceAll("/", ".")} import ${y.symbol} as added_name\n`, use: "    added_name()\n" }
        : { head: `import { ${y.symbol} as addedName } from "${up}${y.file.replace(/\.ts$/, "")}";\n`, use: "  addedName();\n" };
      const opened = ext === "py" ? new RegExp(`^((?:async )?def ${x.symbol}\\([^)]*\\)[^:\\n]*:\\n)`, "m") : new RegExp(`^((?:export )?(?:default )?(?:async )?function ${x.symbol}\\([^{]*\\{\\n)`, "m");
      if (!opened.test(text)) continue;
      const now = text.replace(opened, `$1${add.use}`);
      writeFileSync(join(root, x.file), ext === "py" ? pyHead(now, add.head) : add.head + now);
      return { from: `${x.file}:${x.symbol}`, to: `${y.file}:${y.symbol}` };
    }
  }
  return null;
}
const exported = (root, y) => (y.file.endsWith(".py") ? true : new RegExp(`export (?:async )?function ${y.symbol}\\b`).test(readFileSync(join(root, y.file), "utf-8")));
/** After a module docstring and any `from __future__`, which must come first. */
function pyHead(text, line) {
  const m = /^(?:#[^\n]*\n|\s*\n)*(?:"""[\s\S]*?"""\n|'''[\s\S]*?'''\n)?(?:\s*from __future__[^\n]*\n)*/.exec(text);
  return text.slice(0, m[0].length) + line + text.slice(m[0].length);
}

/** Every disturbance of one case. `withFresh(fn)` gives a new copy each time. */
export function stabilityOf(withFresh, base, files) {
  const folder = withFresh((root) => {
    const done = renameFolder(root, files);
    if (!done) return { skipped: "no folder below the top one" };
    return { renamed: `${done.from} to ${done.to}`, ...compare(base, viewsAt(root), done.rename) };
  });
  const file = withFresh((root) => {
    const ext = files.some((f) => f.endsWith(".ts")) ? "ts" : "py";
    const name = `zz_unrelated.${ext}`;
    if (existsSync(join(root, name))) throw new Error(`${name} is already there`);
    writeFileSync(join(root, name), ext === "ts" ? "export function unrelated(n: number): number {\n  return n + 1;\n}\n" : "def unrelated(n):\n    return n + 1\n");
    return { added: name, ...compare(base, viewsAt(root)) };
  });
  const call = Object.fromEntries(NEW_METHODS.map((m) => [m, withFresh((root) => {
    const added = addCall(root, base[m]);
    if (!added) return { skipped: "no two components with plain functions in one language" };
    return { added, ...compare(base, viewsAt(root))[m] };
  })]));
  return { folderRename: folder, unrelatedFile: file, oneCall: call };
}
