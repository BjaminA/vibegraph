// `import-roots …` (2026-11-03, M-DECLARED.1b): the folders on Python's module
// search path, and the imports nothing answers yet. Zero tokens.
//   list     the roots from the code (sys.path edits), the configuration and
//            the stated entries; the edits the linker could not read
//   gaps     imports no project module answers, by the folder that would
//   propose  a root for each folder that alone answers a gap (PROPOSED)
//   add      state one, cited (a person's lands agreed, a model's PROPOSED)
//   agree / reject / remove   a person's step (actor.mjs refuses it under Claude Code)
import { resolve, join } from "node:path";
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";
import { loadRegistry, saveRegistry, withProposals, decideEntry, stateEntry, stampCites, citeState } from "../../src/server/stated_registry.ts";
import { IMPORT_ROOTS, importRootGaps, proposeImportRoots, pythonRootInputs } from "../../src/server/import_roots.ts";
import { configRoots } from "../../src/server/py_config_roots.ts";
import { classifyTool } from "../../src/shared/stack_taxonomy.ts";
import { buildStackIndex } from "../../src/server/stack.ts";
import { languageForPath } from "../../src/shared/languages.ts";
import { decider } from "./autonomous.mjs";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { actorNote, actorOf } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";

export const IMPORT_ROOTS_USAGE = "import-roots [list] [--json] | gaps [--json] | propose [--dry-run] | add <dir> --cite <file:line>[,…] [--files a,b] [--why \"…\"] | add --outside <path> --modules a,b --cite … | agree <id…|--all> | reject <id…|--all> | remove <id> [--root <dir>]";

const list = (s) => (s === undefined ? undefined : String(s).split(",").map((x) => x.trim()).filter(Boolean));
const known = (top) => { const c = classifyTool("python", top); return c.origin === "stdlib" || c.role !== "unknown"; };

function envelopeOf(root) {
  return loadEnvelope(root, null, pipelineHere(root), { cache: true }).envelope;
}

/** The sys.path edits per file, as the linker reads them. */
function editsOf(root, env) {
  const pipe = pipelineHere(root);
  const py = Object.fromEntries(Object.entries(env.files).filter(([f]) => languageForPath(f)?.id === "python"));
  const inputs = pythonRootInputs(root, Object.keys(env.files));
  const r = spawnSync(pipe.pythonBin, [join(pipe.scriptsDir, "cross_file_link.py"), "--edits"], {
    input: JSON.stringify({ files: py, projectRoot: root, roots: inputs.roots }), encoding: "utf-8", env: { ...process.env, ...pipe.pythonEnv }, maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error((r.stderr || "the linker did not answer").trim().split("\n").slice(-1)[0]);
  return JSON.parse(r.stdout).edits ?? {};
}

const entryLine = (e, root) => {
  const st = citeState(root, e);
  return `  ${e.status === "ratified" ? "agreed  " : "PROPOSED"}  ${e.id.padEnd(22)} ${IMPORT_ROOTS.describe(e.what)}${e.by !== "human" ? `  (${e.by === "facts" ? "read off the code" : "a model's"})` : ""}${st.stale.length || st.gone.length ? `  STALE: ${[...st.stale, ...st.gone].join(", ")} changed` : ""}`;
};

export function runImportRoots(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" }, "dry-run": { type: "boolean" },
      cite: { type: "string" }, files: { type: "string" }, why: { type: "string" }, outside: { type: "string" }, modules: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${IMPORT_ROOTS_USAGE}\n` }; }
  const [sub = "list", ...ids] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadRegistry(root, "import-roots");

  if (sub === "list" || sub === "gaps" || sub === "propose") {
    let env;
    try { env = envelopeOf(root); } catch (e) { return done(`could not parse the project: ${e.message}`, 3); }
    // a name the stack index knows (a table, or a role a person or classify stated) is a package
    const stated = new Set(buildStackIndex(env, root).tools.filter((t) => t.role !== "unknown").map((t) => t.tool));
    const gaps = importRootGaps(env.files, (top) => known(top) || stated.has(top));
    if (sub === "gaps") {
      if (parsed.values.json) return done(JSON.stringify({ gaps }, null, 2));
      if (!gaps.length) return done("every Python import a project module could answer is answered");
      const held = gaps.filter((g) => g.candidates.length), nowhere = gaps.filter((g) => !g.candidates.length);
      return done([`${held.reduce((k, g) => k + g.imports.length, 0)} import(s) of ${held.reduce((k, g) => k + g.modules.length, 0)} name(s) a project folder holds, but nothing puts on the search path:`,
        ...held.map((g) => `  ${g.modules.join(", ")}: ${g.imports.length} import(s), e.g. ${g.imports.slice(0, 2).map((i) => `${i.file}:${i.line}`).join(", ")}\n    ${g.folder !== null ? `would resolve with a root at ${g.folder || "the project root"}/` : `several folders hold one: ${g.candidates.join(", ")} (a person says which)`}`),
        ...(nowhere.length ? ["", `${nowhere.length} name(s) no project folder holds (${nowhere.slice(0, 8).map((g) => g.modules.join(", ")).join(", ")}${nowhere.length > 8 ? ", …" : ""}): packages no table knows (\`classify\` names their roles), or source outside the project (\`import-roots add --outside <path> --modules …\`)`] : []),
        "", `\`import-roots propose\` writes a root for each folder that alone answers; ${whoDecidesText(inSessionAutonomous(root), "a person agrees it", "you agree it (autonomous mode)")}.`].join("\n"));
    }
    if (sub === "propose") {
      const proposed = proposeImportRoots(gaps).map((p) => ({ ...p, stamp: stampCites(root, p.cite) }));
      const next = withProposals(table, proposed);
      const fresh = next.entries.filter((e) => e.status === "proposed" && e.by === "facts");
      if (!parsed.values["dry-run"]) saveRegistry(root, next);
      return done([`${fresh.length} import root(s) proposed${parsed.values["dry-run"] ? " (dry run, nothing written)" : ""}:`,
        ...fresh.map((e) => `${entryLine(e, root)}\n      ${e.why}`), "",
        `${whoDecidesText(inSessionAutonomous(root), "A person agrees each", "You agree each the code bears out (autonomous mode)")} (\`import-roots agree <id>\`, or the inbox); only an agreed root reaches the linker.`].join("\n"));
    }
    let edits;
    try { edits = editsOf(root, env); } catch (e) { return done(`could not read the sys.path edits: ${e.message}`, 3); }
    const all = Object.entries(edits).flatMap(([f, es]) => es.map((e) => ({ file: f, ...e })));
    const read = all.filter((e) => e.root !== undefined), outside = all.filter((e) => e.outside), unread = all.filter((e) => e.root === undefined && !e.outside);
    const cfg = configRoots(root, Object.keys(env.files));
    if (parsed.values.json) return done(JSON.stringify({ edits, config: cfg, stated: table.entries, gaps }, null, 2));
    return done([
      `Python import roots (${Object.keys(edits).length} file(s) edit sys.path):`,
      `  from the code: ${all.length} edit(s); ${read.length} read (${new Set(read.map((e) => e.root)).size} distinct roots), ${outside.length} outside the project, ${unread.length} not read`,
      ...[...new Set(outside.map((e) => e.outside))].map((d) => `    outside: ${d} (${outside.filter((e) => e.outside === d).map((e) => `${e.file}:${e.line}`).slice(0, 3).join(", ")})`),
      ...unread.slice(0, 10).map((e) => `    not read: ${e.file}:${e.line} ${e.expr}`),
      ...(unread.length > 10 ? [`    … ${unread.length - 10} more (--json)`] : []),
      `  from the configuration: ${cfg.length ? cfg.map((r) => `${r.dir || "."}/ (${r.source})`).join(", ") : "none"}`,
      `  stated (.vibegraph/import-roots.json): ${table.entries.length ? "" : "none"}`,
      ...table.entries.map((e) => entryLine(e, root)),
      "", `${gaps.reduce((k, g) => k + g.imports.length, 0)} import(s) nothing answers yet: \`import-roots gaps\`.`,
    ].join("\n"));
  }
  if (sub === "add") {
    const v = parsed.values;
    const cite = list(v.cite) ?? [];
    const what = v.outside !== undefined
      ? { outOfTree: v.outside, ...(list(v.modules) ? { modules: list(v.modules) } : {}), ...(list(v.files) ? { files: list(v.files) } : {}) }
      : { dir: (ids[0] ?? "").replace(/^\.\/?/, "").replace(/\/$/, ""), ...(list(v.files) ? { files: list(v.files) } : {}) };
    if (v.outside === undefined && ids[0] === undefined) return done("name the folder: vibegraph-knowledge import-roots add <dir> --cite <file:line>", 2);
    const id = what.outOfTree !== undefined ? `outside:${(what.modules ?? ["root"]).join("+")}` : `root:${what.dir || "."}`;
    const r = stateEntry(root, table, { id, what, cite, ...(v.why ? { why: v.why } : {}) }, actorOf());
    if (r.error) return done(`refused: ${r.error}`, 1);
    saveRegistry(root, r.table);
    const note = actorNote();
    return done(`${r.entry.status === "ratified" ? "agreed" : "PROPOSED"}: ${IMPORT_ROOTS.describe(r.entry.what)} (${r.entry.id})${r.entry.status === "proposed" ? `\n${whoDecidesText(inSessionAutonomous(root), "a person agrees it", "yours to agree (autonomous mode)")}: \`import-roots agree ${id}\`, or the inbox` : ""}${note ? `\n${note}` : ""}`);
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : ids;
    if (!targets.length) return done(`name the entries, or --all: vibegraph-knowledge import-roots ${sub} <id>`, 2);
    let t = table;
    const said = [];
    for (const id of targets) {
      const r = decideEntry(t, id, sub === "agree", decider(root));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "agreed" : "dropped"} ${id === "*" ? `${r.n} proposed root(s)` : id}`);
    }
    saveRegistry(root, t);
    return done(said.join("\n"));
  }
  if (sub === "remove") {
    const [id] = ids;
    if (!table.entries.some((e) => e.id === id)) return done(`no import root ${id ?? "(none named)"}`, 1);
    saveRegistry(root, { ...table, entries: table.entries.filter((e) => e.id !== id) });
    return done(`removed ${id}`);
  }
  return done(`usage: vibegraph-knowledge ${IMPORT_ROOTS_USAGE}`, 2);
}
