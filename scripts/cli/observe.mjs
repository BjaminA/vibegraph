// `observe …` (2026-12-08, PLAN-M-EXPLAIN E6): what a check of a live system
// returned, dated. Zero tokens; nothing is run here, the command is what the
// person or session ran themselves.
//   record "<fact>" --command "<cmd>" --result "<what came back>" [--lifetime 7d] [--about <id>] [--at <ISO>]
//   list [--json]     every observation with its age; OLD past its lifetime
//   remove <id>       a person's step (actor.mjs refuses it under Claude Code)
// .vibegraph/observed.json is meant to be committed; a credential-shaped
// command or result is refused.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadObserved, saveObserved, recordObservation, removeObservation, formatObservedMd, observationLine, ageOf } from "../../src/server/observed_store.ts";
import { actorOf, actorNote, paneDoor } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";

export const OBSERVE_USAGE = "observe [list] [--json] | record \"<fact>\" --command \"<cmd>\" --result \"<what came back>\" [--lifetime 7d] [--about <map id>] [--at <ISO date>] | remove <id> [--root <dir>]";

export function runObserve(args, { env = process.env, now = new Date() } = {}) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, command: { type: "string" }, result: { type: "string" },
      lifetime: { type: "string" }, about: { type: "string" }, at: { type: "string" }, via: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${OBSERVE_USAGE}\n` }; }
  const [sub = "list", ...pos] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const file = loadObserved(root);

  if (sub === "list") {
    if (parsed.values.json) return done(JSON.stringify({ version: 1, now: now.toISOString(), observations: file.observations.map((o) => ({ ...o, age: ageOf(o, now) })) }, null, 2));
    return done(formatObservedMd(file, now));
  }
  if (sub === "record") {
    const fact = pos.join(" ").trim();
    const { command, result } = parsed.values;
    if (!fact || !command || !result) return done(`record needs the fact, --command and --result\nusage: vibegraph-knowledge ${OBSERVE_USAGE}`, 2);
    const by = actorOf(env);
    const r = recordObservation(file, { fact, command, result, lifetime: parsed.values.lifetime, about: parsed.values.about, at: parsed.values.at }, { by, ...(paneDoor(env, args) === "pane" ? { via: "pane" } : {}) }, now);
    if ("error" in r) return done(`refused: ${r.error}`, 1);
    saveObserved(root, r.file);
    const note = by === "agent" ? actorNote(env) : null;
    return done([`recorded ${observationLine(r.observation, now)}`, ...(note ? [note] : []), "Commit .vibegraph/observed.json so the next reader sees the check and its age."].join("\n"));
  }
  if (sub === "remove") {
    const [id] = pos;
    const next = id ? removeObservation(file, id) : null;
    if (!next) return done(`no observation ${id ?? "(none named)"}`, 1);
    saveObserved(root, next);
    return done(`removed ${id}`);
  }
  return done(`unknown: observe ${sub}\nusage: vibegraph-knowledge ${OBSERVE_USAGE}`, 2);
}
