// `fact …` (2026-12-08, PLAN-M-EXPLAIN E7): stated facts the code cannot say,
// each quoted from a project document. Zero tokens.
//   list [--json]   every fact with its quote, its place and STALE / GONE
//   add "<fact>" --topic goal|governance|topology|other --doc <file> --quote "<the document's words>" [--id] [--why]
//                   a person's lands agreed; a model's (under Claude Code) waits
//   agree / reject / remove   a person's step (actor.mjs refuses it under Claude Code)
// .vibegraph/facts.json is meant to be committed.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadRegistry, saveRegistry, decideEntry, stateEntry } from "../../src/server/stated_registry.ts";
import { factInput, factLine, factState, formatFactsMd, statedFacts } from "../../src/server/stated_facts.ts";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";
import { decider } from "./autonomous.mjs";
import { actorNote, actorOf } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";

export const FACT_USAGE = "fact [list] [--json] | add \"<fact>\" --topic goal|governance|topology|other --doc <file> --quote \"<the document's words>\" [--id <id>] [--why \"…\"] | agree <id…|--all> | reject <id…|--all> | remove <id> [--root <dir>]";

export function runFact(args, { env = process.env } = {}) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" },
      topic: { type: "string" }, doc: { type: "string" }, quote: { type: "string" }, id: { type: "string" }, why: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${FACT_USAGE}\n` }; }
  const [sub = "list", ...pos] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadRegistry(root, "fact");

  if (sub === "list") {
    const facts = statedFacts(root);
    if (parsed.values.json) return done(JSON.stringify({ version: 1, facts: facts.map((f) => ({ ...f.entry, state: f.state })) }, null, 2));
    const waiting = facts.filter((f) => f.entry.status === "proposed").length;
    return done(formatFactsMd(facts) + (waiting ? `\n${waiting} ${whoDecidesText(inSessionAutonomous(root, env),
      "wait for a person: `fact agree <id>` (or --all), or the inbox.",
      "wait to be agreed (autonomous mode: agree the ones the quote supports, `fact agree <id>`; reject the rest).")}` : ""));
  }
  if (sub === "add") {
    const v = parsed.values;
    const text = pos.join(" ").trim();
    if (!text || !v.topic || !v.doc || !v.quote) return done(`add needs the fact, --topic, --doc and --quote\nusage: vibegraph-knowledge ${FACT_USAGE}`, 2);
    const doc = v.doc.replace(/\\/g, "/").replace(/^\.\//, "");
    const r0 = factInput(root, { topic: v.topic, text, quote: v.quote, doc }, v.id, table.entries.map((e) => e.id));
    if (r0.error) return done(`refused: ${r0.error}`, 1);
    const r = stateEntry(root, table, { ...r0.input, ...(v.why ? { why: v.why } : {}) }, actorOf(env));
    if (r.error) return done(`refused: ${r.error}`, 1);
    saveRegistry(root, r.table);
    const note = actorNote(env);
    return done(`${r.entry.status === "ratified" ? "agreed" : "PROPOSED (a person agrees it: `fact agree " + r.entry.id + "`, or the inbox)"}: ${factLine({ entry: r.entry, state: factState(root, r.entry.what) })}${note ? `\n${note}` : ""}`);
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : pos;
    if (!targets.length) return done(`name the facts, or --all: vibegraph-knowledge fact ${sub} <id>`, 2);
    let t = table;
    const said = [];
    for (const id of targets) {
      const r = decideEntry(t, id, sub === "agree", decider(root, env));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "agreed" : "dropped"} ${id === "*" ? `${r.n} proposed fact(s)` : id}`);
    }
    saveRegistry(root, t);
    return done(said.join("\n"));
  }
  if (sub === "remove") {
    const [id] = pos;
    if (!table.entries.some((e) => e.id === id)) return done(`no fact ${id ?? "(none named)"}`, 1);
    saveRegistry(root, { ...table, entries: table.entries.filter((e) => e.id !== id) });
    return done(`removed ${id}`);
  }
  return done(`usage: vibegraph-knowledge ${FACT_USAGE}`, 2);
}
