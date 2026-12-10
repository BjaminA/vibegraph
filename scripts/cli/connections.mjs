// `connection …` (2026-12-09, a field review of the edge grammar): what one
// edge carries that the code cannot show (the page's origin is TLS, a client
// authenticates), quoted from a project document. Zero tokens.
//   list [--json]
//   add <from> <to> --protection tls|mtls|none | --check auth|credential|policy|schema|allowlist|handshake
//       "<the fact>" --doc <file> --quote "<the document's words>" [--id] [--why]
//       a person's lands agreed; a model's (under Claude Code) waits
//   agree / reject / remove   a person's step (actor.mjs refuses it under Claude Code)
// .vibegraph/connections.json is meant to be committed.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadRegistry, saveRegistry, decideEntry, stateEntry } from "../../src/server/stated_registry.ts";
import { CONNECTIONS, connectionFacts, connectionLine } from "../../src/server/connection_facts.ts";
import { factState, findQuote } from "../../src/server/stated_facts.ts";
import { decider } from "./autonomous.mjs";
import { actorNote, actorOf } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const CONNECTION_USAGE = "connection [list] [--json] | add <from-box> <to-box> (--protection tls|mtls|none | --check auth|credential|policy|schema|allowlist|handshake) \"<the fact>\" --doc <file> --quote \"<the document's words>\" [--id <id>] [--why \"…\"] | agree <id…|--all> | reject <id…|--all> | remove <id> [--root <dir>]";

export function runConnection(args, { env = process.env } = {}) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" },
      protection: { type: "string" }, check: { type: "string" },
      doc: { type: "string" }, quote: { type: "string" }, id: { type: "string" }, why: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${CONNECTION_USAGE}\n` }; }
  const [sub = "list", ...pos] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadRegistry(root, "connection");

  if (sub === "list") {
    const all = connectionFacts(root);
    if (parsed.values.json) return done(JSON.stringify({ version: 1, connections: all.map((f) => ({ ...f.entry, state: f.state })) }, null, 2));
    if (!all.length) return done(`No connection facts. Say one: vibegraph ${CONNECTION_USAGE.slice(0, CONNECTION_USAGE.indexOf(" | agree")).replace("[list] [--json] | ", "")}`);
    return done(all.map((f) => `- ${connectionLine(f)}`).join("\n"));
  }
  if (sub === "add") {
    const v = parsed.values;
    const [from, to, ...words] = pos;
    const text = words.join(" ").trim();
    const channel = v.protection ? "protection" : v.check ? "checks" : null;
    if (!from || !to || !text || !channel || !v.doc || !v.quote) return done(`add needs the two boxes, --protection or --check, the fact, --doc and --quote\nusage: vibegraph-knowledge ${CONNECTION_USAGE}`, 2);
    const doc = v.doc.replace(/\\/g, "/").replace(/^\.\//, "");
    const what = { from, to, channel, value: v.protection ?? v.check, text, quote: v.quote.trim(), doc };
    const bad = CONNECTIONS.validateWhat(what);
    if (bad) return done(`refused: ${bad}`, 1);
    let line = null;
    try { line = findQuote(readFileSync(join(root, doc), "utf8"), what.quote); } catch { return done(`refused: ${doc} is not a file in the project`, 1); }
    if (!line) return done(`refused: the quote is not in ${doc}: quote the document's own words`, 1);
    let n = 1;
    while (table.entries.some((e) => e.id === `conn-${n}`)) n++;
    const r = stateEntry(root, table, { id: v.id ?? `conn-${n}`, what, cite: [`${doc}:${line}`], ...(v.why ? { why: v.why } : {}) }, actorOf(env));
    if (r.error) return done(`refused: ${r.error}`, 1);
    saveRegistry(root, r.table);
    const note = actorNote(env);
    return done(`${r.entry.status === "ratified" ? "agreed" : "PROPOSED (a person agrees it: `connection agree " + r.entry.id + "`, or the inbox)"}: ${connectionLine({ entry: r.entry, state: factState(root, what) })}${note ? `\n${note}` : ""}`);
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : pos;
    if (!targets.length) return done(`name the connection facts, or --all: vibegraph-knowledge connection ${sub} <id>`, 2);
    let t = table;
    const said = [];
    for (const id of targets) {
      const r = decideEntry(t, id, sub === "agree", decider(root, env));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "agreed" : "dropped"} ${id === "*" ? `${r.n} proposed connection fact(s)` : id}`);
    }
    saveRegistry(root, t);
    return done(said.join("\n"));
  }
  if (sub === "remove") {
    const [id] = pos;
    if (!table.entries.some((e) => e.id === id)) return done(`no connection fact ${id ?? "(none named)"}`, 1);
    saveRegistry(root, { ...table, entries: table.entries.filter((e) => e.id !== id) });
    return done(`removed ${id}`);
  }
  return done(`usage: vibegraph-knowledge ${CONNECTION_USAGE}`, 2);
}
