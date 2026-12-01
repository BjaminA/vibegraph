// `io-effects …` (2026-11-03, M-DECLARED.3): which calls read or write a file.
// Zero tokens.
//   list     the shipped catalogue's size and the project's own entries
//   gaps     calls that look like reads or writes that nothing covers, and the
//            project's functions that write or read their own parameter
//   propose  one entry per such function (PROPOSED)
//   add      state one, cited (a person's lands agreed, a model's PROPOSED)
//   agree / reject / remove   a person's step (actor.mjs refuses it under Claude Code)
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import catalogue from "../io_effects.json" with { type: "json" };
import { loadRegistry, saveRegistry, withProposals, decideEntry, stateEntry, stampCites, citeState } from "../../src/server/stated_registry.ts";
import { IO_EFFECTS, ioEffectGaps, proposeIoEffects } from "../../src/server/io_effects.ts";
import { decider } from "./autonomous.mjs";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { actorNote, actorOf } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";

export const IO_EFFECTS_USAGE = "io-effects [list] [--json] | gaps [--json] | propose [--dry-run] | add <call> --op read|write [--path N] --cite <file:line>[,…] [--why \"…\"] | agree <id…|--all> | reject <id…|--all> | remove <id> [--root <dir>]";

const list = (s) => (s === undefined ? undefined : String(s).split(",").map((x) => x.trim()).filter(Boolean));
const entryLine = (e, root) => {
  const st = citeState(root, e);
  return `  ${e.status === "ratified" ? "agreed  " : "PROPOSED"}  ${e.id.padEnd(24)} ${IO_EFFECTS.describe(e.what)}${e.by !== "human" ? `  (${e.by === "facts" ? "read off the code" : "a model's"})` : ""}${st.stale.length || st.gone.length ? `  STALE: ${[...st.stale, ...st.gone].join(", ")} changed` : ""}`;
};

export function runIoEffects(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" }, "dry-run": { type: "boolean" },
      cite: { type: "string" }, why: { type: "string" }, op: { type: "string" }, path: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${IO_EFFECTS_USAGE}\n` }; }
  const [sub = "list", ...ids] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadRegistry(root, "io-effects");
  const agreed = table.entries.filter((e) => e.status === "ratified");

  if (sub === "list") {
    if (parsed.values.json) return done(JSON.stringify({ shipped: catalogue.effects, stated: table.entries }, null, 2));
    return done([
      `The I/O catalogue: ${catalogue.effects.length} library calls that read or write a file (scripts/io_effects.json), stamped by the parser.`,
      `The project's own (.vibegraph/io-effects.json): ${table.entries.length ? "" : "none"}`,
      ...table.entries.map((e) => entryLine(e, root)),
      "", "`io-effects gaps` lists the calls that look like reads or writes and nothing covers.",
    ].join("\n"));
  }
  if (sub === "gaps" || sub === "propose") {
    let env;
    try { env = loadEnvelope(root, null, pipelineHere(root), { cache: true }).envelope; } catch (e) { return done(`could not parse the project: ${e.message}`, 3); }
    const { gaps, helpers } = ioEffectGaps(env.files, agreed);
    if (sub === "propose") {
      const proposed = proposeIoEffects(helpers).map((p) => ({ ...p, stamp: stampCites(root, p.cite) }));
      const next = withProposals(table, proposed);
      const fresh = next.entries.filter((e) => e.status === "proposed" && e.by === "facts");
      if (!parsed.values["dry-run"]) saveRegistry(root, next);
      return done([`${fresh.length} I/O effect(s) proposed${parsed.values["dry-run"] ? " (dry run, nothing written)" : ""}:`,
        ...fresh.map((e) => `${entryLine(e, root)}\n      ${e.why}`), "",
        `${whoDecidesText(inSessionAutonomous(root), "A person agrees each", "You agree each the code bears out (autonomous mode)")} (\`io-effects agree <id>\`, or the inbox); an agreed entry feeds the data zones and the contracts.`].join("\n"));
    }
    if (parsed.values.json) return done(JSON.stringify({ gaps, helpers }, null, 2));
    return done([
      `${helpers.length} project function(s) that write or read the file a parameter names${helpers.length ? ":" : ""}`,
      ...helpers.slice(0, 20).map((h) => `  ${h.call}(…) ${h.op === "write" ? "writes" : "reads"} its argument ${h.path}: ${h.file}:${h.line}, ${h.uses} call(s)`),
      "", `${gaps.reduce((k, g) => k + g.sites.length, 0)} call(s) of ${gaps.length} name(s) look like reads or writes and nothing covers${gaps.length ? ":" : ""}`,
      ...gaps.slice(0, 20).map((g) => `  ${g.call}: ${g.sites.length}, e.g. ${g.sites.slice(0, 2).map((s) => `${s.file}:${s.line}`).join(", ")}`),
      ...(gaps.length > 20 ? [`  … ${gaps.length - 20} more (--json)`] : []),
      "", "`io-effects propose` writes an entry for each function above; `io-effects add <call> --op write --path 0 --cite <file:line>` states one the code does not show.",
    ].join("\n"));
  }
  if (sub === "add") {
    const v = parsed.values;
    const [call] = ids;
    if (!call) return done("name the call: vibegraph-knowledge io-effects add write_manifest --op write --path 0 --cite <file:line>", 2);
    const what = { call, op: v.op, path: v.path === undefined ? 0 : Number(v.path) };
    const r = stateEntry(root, table, { id: `call:${call.replace(/^\*\./, "any.")}`, what, cite: list(v.cite) ?? [], ...(v.why ? { why: v.why } : {}) }, actorOf());
    if (r.error) return done(`refused: ${r.error}`, 1);
    saveRegistry(root, r.table);
    const note = actorNote();
    return done(`${r.entry.status === "ratified" ? "agreed" : "PROPOSED"}: ${IO_EFFECTS.describe(r.entry.what)} (${r.entry.id})${note ? `\n${note}` : ""}`);
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : ids;
    if (!targets.length) return done(`name the entries, or --all: vibegraph-knowledge io-effects ${sub} <id>`, 2);
    let t = table;
    const said = [];
    for (const id of targets) {
      const r = decideEntry(t, id, sub === "agree", decider(root));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "agreed" : "dropped"} ${id === "*" ? `${r.n} proposed entr(ies)` : id}`);
    }
    saveRegistry(root, t);
    return done(said.join("\n"));
  }
  if (sub === "remove") {
    const [id] = ids;
    if (!table.entries.some((e) => e.id === id)) return done(`no I/O effect ${id ?? "(none named)"}`, 1);
    saveRegistry(root, { ...table, entries: table.entries.filter((e) => e.id !== id) });
    return done(`removed ${id}`);
  }
  return done(`usage: vibegraph-knowledge ${IO_EFFECTS_USAGE}`, 2);
}
