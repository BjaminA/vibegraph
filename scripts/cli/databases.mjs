// `databases …` (2026-11-03, M-BINDINGS): which database each table lives in,
// where the code does not say (src/server/database_binding.ts). Zero tokens.
// `propose` reads the selectors the code shows; `add` / `edit` state one (a
// person's lands agreed, a model's lands PROPOSED); agreeing, rejecting or
// removing one is a person's step (refused when Claude Code runs it, actor.mjs).
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadDatabases, saveDatabases, proposeDatabases, withDatabaseProposal, decideDatabase, stateDatabase } from "../../src/server/database_binding.ts";
import { dataZonesForProject } from "../../src/server/data_zones.ts";
import { decider } from "./autonomous.mjs";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { actorNote, actorOf } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";

export const DATABASES_USAGE = "databases [list] [--json] | propose [--dry-run] | add|edit <id> [--env A,B] [--names x,y] [--schemas s,t] [--tables a,b] [--why \"…\"] | agree <id…|--all> | reject <id…|--all> | remove <id> [--root <dir>]";

const list = (s) => (s === undefined ? undefined : String(s).split(",").map((x) => x.trim()).filter(Boolean));
const holds = (d) => [...(d.holds.schemas ?? []).map((s) => `schema ${s}`), ...(d.holds.tables ?? [])].join(", ") || "nothing said yet";
const line = (d) => `  ${d.status === "ratified" ? "agreed  " : "PROPOSED"}  ${d.id.padEnd(16)} ${[...(d.env ?? []), ...(d.names ?? [])].join(", ")}  holds: ${holds(d)}${d.by !== "human" ? `  (${d.by === "facts" ? "read off the code" : "a model's"})` : ""}`;

export function runDatabases(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" }, "dry-run": { type: "boolean" },
      env: { type: "string" }, names: { type: "string" }, schemas: { type: "string" }, tables: { type: "string" }, why: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${DATABASES_USAGE}\n` }; }
  const [sub = "list", ...ids] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadDatabases(root);
  if (sub === "list") {
    if (parsed.values.json) return done(JSON.stringify({ version: 1, databases: table.databases }, null, 2));
    if (!table.databases.length) return done(`no databases stated (.vibegraph/databases.json): \`vibegraph-knowledge databases propose\` reads them off the code; ${whoDecidesText(inSessionAutonomous(root), "a person agrees", "you agree (autonomous mode)")} which tables each holds`);
    const waiting = table.databases.filter((d) => d.status === "proposed").length;
    return done([`Which database each table lives in (.vibegraph/databases.json):`, ...table.databases.map(line), "",
      waiting ? `${waiting} wait ${whoDecidesText(inSessionAutonomous(root), "for a person", "for you (autonomous mode: agree each one the code or documents bear out, reject the rest)")}: \`databases agree <id>…\` (or --all), \`databases reject <id>…\`. The lenses read only the agreed ones.` : "Every entry is agreed."].join("\n"));
  }
  if (sub === "propose") {
    let env;
    try { env = loadEnvelope(root, null, pipelineHere(root), { cache: true }).envelope; } catch (e) { return done(`could not parse the project: ${e.message}`, 3); }
    const z = dataZonesForProject(root, env, undefined, { databases: [] });
    const ops = z.tables.flatMap((t) => [...t.writers, ...t.readers]);
    const proposed = proposeDatabases(ops);
    const next = withDatabaseProposal(table, proposed);
    const fresh = next.databases.filter((d) => d.status === "proposed" && d.by === "facts");
    if (!parsed.values["dry-run"]) saveDatabases(root, next);
    const unsaid = ops.filter((o) => !o.store).length;
    return done([`${fresh.length} database(s) proposed${parsed.values["dry-run"] ? " (dry run, nothing written)" : ""}; ${next.databases.length - fresh.length} kept:`,
      ...fresh.map((d) => `${line(d)}\n      ${d.evidence.join("\n      ")}`), "",
      `${unsaid} of ${ops.length} SQL operation(s) name no database in the code; a table a person puts in a database (--schemas, --tables) settles them.`,
      `Say what each holds (\`databases edit <id> --schemas sales --tables orders\`), then ${whoDecidesText(inSessionAutonomous(root), "a person agrees", "you agree (autonomous mode)")}: \`databases agree <id>…\`, or the inbox.`].join("\n"));
  }
  if (sub === "add" || sub === "edit") {
    const [id] = ids;
    if (!id) return done(`name the database: vibegraph-knowledge databases ${sub} <id> --env NAME_URL --schemas sales`, 2);
    const prior = table.databases.find((d) => d.id === id);
    if (sub === "edit" && !prior) return done(`no database ${id}: \`databases add ${id} …\` states one`, 1);
    if (sub === "add" && prior) return done(`${id} is already stated: \`databases edit ${id} …\` changes it`, 1);
    const v = parsed.values;
    const by = actorOf();
    const r = stateDatabase(table, {
      id,
      ...((list(v.env) ?? prior?.env)?.length ? { env: list(v.env) ?? prior.env } : {}),
      ...((list(v.names) ?? prior?.names)?.length ? { names: list(v.names) ?? prior.names } : {}),
      holds: {
        ...((list(v.schemas) ?? prior?.holds.schemas)?.length ? { schemas: list(v.schemas) ?? prior.holds.schemas } : {}),
        ...((list(v.tables) ?? prior?.holds.tables)?.length ? { tables: list(v.tables) ?? prior.holds.tables } : {}),
      },
      ...(v.why ?? prior?.why ? { why: v.why ?? prior.why } : {}),
    }, by);
    if (r.error) return done(`refused: ${r.error}`, 1);
    saveDatabases(root, r.table);
    const note = actorNote();
    const e = r.entry;
    return done(`${e.status === "ratified" ? "agreed" : "PROPOSED"}: ${e.id}, reached through ${[...(e.env ?? []), ...(e.names ?? [])].join(", ")}, holds ${holds(e)}${e.status === "proposed" ? `\n${whoDecidesText(inSessionAutonomous(root), "a person agrees it", "yours to agree (autonomous mode)")}: \`databases agree ${id}\`, or the inbox` : ""}${note ? `\n${note}` : ""}`);
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : ids;
    if (!targets.length) return done(`name the databases, or --all: vibegraph-knowledge databases ${sub} <id>`, 2);
    let t = table;
    const said = [];
    for (const id of targets) {
      const r = decideDatabase(t, id, sub === "agree", decider(root));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "agreed" : "dropped"} ${id === "*" ? `${r.n} proposed database(s)` : id}`);
    }
    saveDatabases(root, t);
    return done(said.join("\n"));
  }
  if (sub === "remove") {
    const [id] = ids;
    if (!table.databases.some((d) => d.id === id)) return done(`no database ${id ?? "(none named)"}`, 1);
    saveDatabases(root, { ...table, databases: table.databases.filter((d) => d.id !== id) });
    return done(`removed ${id}`);
  }
  return done(`usage: vibegraph-knowledge ${DATABASES_USAGE}`, 2);
}
