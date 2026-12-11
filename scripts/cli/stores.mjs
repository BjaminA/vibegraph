// `stores …` (2026-10-30, a field review): the project's data stores
// (src/server/store_table.ts). Zero tokens. `propose` reads the code's paths,
// .gitignore, JSON Schemas and CI; agreeing or rejecting an entry is a
// person's step (refused when Claude Code runs it, actor.mjs).
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadStores, saveStores, proposeStores, withProposal, decideStore } from "../../src/server/store_table.ts";
import { holdsFor, holdsLine } from "../../src/server/store_holds.ts";
import { decider } from "./autonomous.mjs";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";
import { loadEnvelope } from "../quality_check.mjs";
import { cliPath } from "./winpath.mjs";

export const STORES_USAGE = "stores [list] [--json] | propose [--dry-run] | agree <glob…|--all> | reject <glob…|--all> | holds <path…> [--json] [--root <dir>]";

const line = (e) => `  ${e.status === "ratified" ? "ratified" : "PROPOSED"}  ${e.kind.padEnd(11)} ${e.glob}${e.writers.length ? `  written by ${e.writers.slice(0, 3).join(", ")}${e.writers.length > 3 ? " …" : ""}` : ""}${e.readers.length ? `  read by ${e.readers.length}` : ""}`;

export function runStores(args, { pipeline } = {}) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" }, "dry-run": { type: "boolean" } } }); } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${STORES_USAGE}\n` }; }
  const [sub = "list", ...globs] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadStores(root);
  // 2026-12-10: what a path holds, for a guard that asks before a command runs
  // (src/server/store_holds.ts). No parse; relative paths are read from the
  // current folder. Exit 0 whatever it finds: the caller decides.
  if (sub === "holds") {
    if (!globs.length) return done(`name the paths: vibegraph-knowledge stores holds data/ dist/out.json [--json]`, 2);
    const report = holdsFor(root, globs);
    if (parsed.values.json) return done(JSON.stringify(report, null, 2));
    return done([...report.paths.map(holdsLine), "", report.limits].join("\n"));
  }
  if (sub === "list") {
    if (parsed.values.json) return done(JSON.stringify(table, null, 2));
    if (!table.entries.length) return done(`no data stores stated (.vibegraph/stores.json): \`vibegraph-knowledge stores propose\` reads them off the code, ${whoDecidesText(inSessionAutonomous(root), "a person agrees each", "you agree each (autonomous mode)")}`);
    const waiting = table.entries.filter((e) => e.status === "proposed").length;
    return done([`The project's data stores (.vibegraph/stores.json):`, ...table.entries.map(line), "",
      waiting ? `${waiting} wait ${whoDecidesText(inSessionAutonomous(root), "for a person", "for you (autonomous mode: agree each one the code or documents bear out, reject the rest)")}: \`stores agree <glob>…\` (or --all), \`stores reject <glob>…\`. Rules and hooks read only the ratified ones.` : "Every entry is ratified."].join("\n"));
  }
  if (sub === "propose") {
    let env;
    try { env = loadEnvelope(root, undefined, pipeline ?? {}).envelope; } catch (e) { return done(`could not parse the project: ${e.message}`, 3); }
    const notes = [];
    const proposed = proposeStores(root, env.files ?? {}, notes);
    const next = withProposal(table, proposed);
    const fresh = next.entries.filter((e) => e.status === "proposed");
    if (!parsed.values["dry-run"]) saveStores(root, next);
    return done([`${fresh.length} store(s) proposed${parsed.values["dry-run"] ? " (dry run, nothing written)" : ""}; ${next.entries.length - fresh.length} ratified kept:`, ...fresh.map((e) => `${line(e)}\n      evidence: ${e.evidence.slice(0, 3).join("; ")}`), "",
      ...(notes.length ? ["Left out:", ...notes.map((n) => `  ${n}`), ""] : []),
      `${whoDecidesText(inSessionAutonomous(root), "A person agrees or rejects each", "You agree or reject each (autonomous mode)")}: \`stores agree <glob>…\` / \`stores reject <glob>…\`, or the inbox.`].join("\n"));
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : globs;
    if (!targets.length) return done(`name the stores, or --all: vibegraph-knowledge stores ${sub} 'data/**'`, 2);
    let t = table;
    const said = [];
    for (const g of targets) {
      const r = decideStore(t, g, sub === "agree", decider(root));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "ratified" : "dropped"} ${g === "*" ? `${r.n} proposed store(s)` : g}`);
    }
    saveStores(root, t);
    return done(said.join("\n"));
  }
  return done(`usage: vibegraph-knowledge ${STORES_USAGE}`, 2);
}
