// `software …` (2026-09-30): specs for the tools a project builds on, drafted
// from their own documents behind a citation gate and ratified by a person
// (src/server/software_{store,draft,apply}.ts).
//
// `add` is the one step here that SPENDS TOKENS (one model call) and the one
// that may touch the network: `--from https://…` fetches that page, and
// nothing else is ever fetched. `--dry-run` prints the prompt and spends
// nothing; `--reply <file>` uses a saved model reply instead of spawning.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { spawnClassifier } from "./classify.mjs";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { listSpecs, loadSpec, removeSpec, isSafeTool } from "../../src/server/software_store.ts";
import { buildSpecPrompt, htmlToText, specCoverage, thinSpecNote } from "../../src/server/software_draft.ts";
import { fetchDocs, gateAndSaveSpec, keptReplyPath } from "../../src/server/software_add.ts";
import { ratifySpec, specIntoPlan } from "../../src/server/software_server.ts";
import { formatSpecMd, specUsage } from "../../src/server/software_apply.ts";
import { runSoftwareEdit, SOFTWARE_EDIT_HELP } from "./software_edit.mjs";
import { actorOf } from "./actor.mjs";
import { isLifted } from "./autonomous.mjs";
import { cliPath } from "./winpath.mjs";
import { givenRootFlag } from "./root_arg.mjs";

export const SOFTWARE_USAGE = `software add <tool> --from <url|file>… | list | show <tool> | edit <tool> | rule … | unknown … | ratify <tool> | plan <tool> | remove <tool>
                                  [--root <dir>] [--json]   a spec for a tool the project builds on, cited from its own docs
                                  (.vibegraph/software/); \`add\` SPENDS TOKENS and fetches the --from URLs (--dry-run: neither)`;

const HELP = `usage: vibegraph-knowledge ${SOFTWARE_USAGE}

  add <tool> --from <url|file> [--from …] [--hint "…"] [--model m] [--dry-run] [--reply <file>]
                     read the documents, ask a model for the spec (one call), keep only what quotes them;
                     saved as a DRAFT — nothing uses it until it is ratified
  list [--json]      every spec, draft or ratified
  show <tool> [--usage] [--json]   the spec with every quote; --usage adds where the code calls it
  ratify <tool>      re-check every quote against the saved sources, then mark it ratified (a person's step)
  plan <tool> [--param name=value …] [--rules s1,s4]   put the tool and its rules into the plan (all
                     proposed) — core rules first, as many as the plan has room for, the rest named; --rules
                     chooses which; a rule's {placeholders} are the project's own names, filled from --param;
                     run again after a spec edit and the planned rules that changed are updated (back to proposed)
${SOFTWARE_EDIT_HELP}
  remove <tool>`;

const MAX_BYTES = 5 * 1024 * 1024;

export async function readFrom(ref, root) {
  if (/^https?:\/\//i.test(ref)) return fetchDocs(ref, { root });
  // a path `setup` printed (an installed README) is the project's: found from its root too
  const file = existsSync(resolve(ref)) || !root ? resolve(ref) : resolve(root, ref);
  if (!existsSync(file)) return { error: `${ref}: no such file` };
  const body = readFileSync(file, "utf-8");
  if (body.length > MAX_BYTES) return { error: `${ref}: over ${MAX_BYTES / 1024 / 1024} MB` };
  return { text: /\.html?$/i.test(file) ? htmlToText(body) : body };
}

export async function runSoftware(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, from: { type: "string", multiple: true }, hint: { type: "string" },
      model: { type: "string" }, "dry-run": { type: "boolean" }, reply: { type: "string" }, usage: { type: "boolean" },
      param: { type: "string", multiple: true }, rules: { type: "string" },
      id: { type: "string" }, text: { type: "string" }, why: { type: "string" }, check: { type: "string" },
      core: { type: "boolean" }, "not-core": { type: "boolean" }, cite: { type: "string" },
      question: { type: "string" }, matters: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\n\n${HELP}\n` }; }
  const [sub, second, third] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  if (!sub || sub === "help") return done(HELP, sub ? 0 : 2);
  // `rule add <tool>` / `unknown remove <tool>`: the action comes before the tool.
  const tool = sub === "rule" || sub === "unknown" ? third : second;
  if (sub === "edit" || sub === "rule" || sub === "unknown") {
    const spec = isSafeTool(tool) ? loadSpec(root, tool) : null;
    if (!spec) return done(`no spec for ${tool ?? "(give the tool)"} (vibegraph-knowledge software list)`, 1);
    return runSoftwareEdit({ root, spec, action: sub, sub: second, values: parsed.values, done });
  }
  if (sub === "list") {
    const specs = listSpecs(root);
    if (parsed.values.json) return done(JSON.stringify(specs, null, 2));
    if (!specs.length) return done("no software specs (.vibegraph/software/) — draft one: vibegraph-knowledge software add <tool> --from <docs url or file>");
    return done(specs.map((s) => `${s.tool.padEnd(24)} ${s.status.padEnd(9)} ${s.role.padEnd(14)} ${s.operations.length} operations, ${s.rules.length} rules${s.gate?.inferred.length ? `, ${s.gate.inferred.length} inferred` : ""} — ${s.sources.map((x) => x.ref).join(", ")}`).join("\n"));
  }
  if (!isSafeTool(tool)) return done(`${sub} needs a tool name`, 2);

  if (sub === "add") {
    const refs = parsed.values.from ?? [];
    if (!refs.length) return done("add needs --from <url or file> (one or more): the documents the spec is drawn from", 2);
    const texts = [];
    for (const ref of refs) {
      const r = await readFrom(ref, root);
      if (r.error) return done(`could not read ${r.error}`, 1);
      if (!r.text.trim()) return done(`${ref} has no text`, 1);
      texts.push({ ref, text: r.text });
    }
    const prompt = buildSpecPrompt(tool, texts, parsed.values.hint);
    if (parsed.values["dry-run"]) return done(`(dry run — nothing spent, nothing saved)\n\n${prompt}`);
    let reply, by;
    if (parsed.values.reply) { reply = readFileSync(resolve(parsed.values.reply), "utf-8"); by = `saved reply ${parsed.values.reply}`; }
    else {
      const r = spawnClassifier({ prompt, model: parsed.values.model, cwd: root });
      if (!r.ok) return done(`the model could not be run: ${r.error}`, 3);
      reply = r.text; by = r.label + (parsed.values.model ? ` --model ${parsed.values.model}` : "");
    }
    // A refused reply is KEPT (2026-10-20): the live run paid for the same
    // draft twice when a parse refusal threw the reply away.
    const keep = (why) => {
      if (parsed.values.reply) return done(`refused: ${why}`, 1);
      const file = keptReplyPath(root, tool);
      try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, reply); } catch { return done(`refused: ${why}`, 1); }
      return done(`refused: ${why}\nthe reply is kept: ${file}\nre-run without spending: vibegraph-knowledge software add ${tool} ${refs.map((r) => `--from ${r}`).join(" ")} ${givenRootFlag()}--reply ${file}`, 1);
    };
    // parsed, gated and saved by the function the app's setup run uses (software_add.ts)
    const g = gateAndSaveSpec(root, tool, texts, reply, by);
    if (g.error) return keep(g.error);
    const cov = specCoverage(g.spec);
    return done([
      `drafted .vibegraph/software/ ${tool}: ${g.spec.operations.length} operations, ${g.spec.states.length} states, ${g.spec.permissions.length} permissions, ${g.spec.rules.length} rules — a DRAFT, used nowhere until ratified`,
      `citation gate: ${g.dropped.length} dropped (quote not in the documents), ${g.inferred.length} inferred (no quote)`,
      ...g.dropped.map((d) => `  dropped: ${d}`), ...g.inferred.map((d) => `  inferred: ${d}`),
      ...(cov.thin ? [`THIN SOURCE: ${thinSpecNote(tool, cov)} — e.g. vibegraph-knowledge software add ${tool} ${refs.map((r) => `--from ${r}`).join(" ")} --from <the API reference page>`] : []),
      `read it: vibegraph-knowledge software show ${tool}; then: vibegraph-knowledge software ratify ${tool}`,
    ].join("\n"));
  }
  const spec = loadSpec(root, tool);
  if (!spec) return done(`no spec for ${tool} (vibegraph-knowledge software list)`, 1);
  if (sub === "show") {
    if (parsed.values.json) return done(JSON.stringify(spec, null, 2));
    let usage;
    if (parsed.values.usage) usage = specUsage(spec, loadEnvelope(root, null, pipelineHere(root), { cache: true }).envelope.files);
    return done(formatSpecMd(spec, usage));
  }
  if (sub === "ratify") {
    const r = isLifted() ? ratifySpec(root, tool, new Date(), { who: "agent", via: "autonomous" }) : ratifySpec(root, tool);
    if (r.error) return done(`refused: ${r.error}`, 1);
    const inferred = spec.gate?.inferred.length ?? 0;
    return done(`${r.message}${isLifted() ? " by the agent (autonomous mode)" : ""}${inferred ? ` (with ${inferred} inferred item(s) — not in its docs, now accepted by ${isLifted() ? "the agent" : "you"})` : ""}: the stack index, the plan and the hooks use it now`);
  }
  if (sub === "remove") return removeSpec(root, tool) ? done(`removed ${tool}`) : done(`no spec for ${tool}`, 1);
  if (sub === "plan") {
    const params = {};
    for (const kv of parsed.values.param ?? []) {
      const m = /^(\w+)=(.+)$/.exec(kv);
      if (!m) return done(`--param wants name=value (got ${kv})`, 2);
      params[m[1]] = m[2];
    }
    const only = parsed.values.rules ? parsed.values.rules.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    const r = specIntoPlan(root, tool, params, actorOf(), only);
    return r.error ? done(`refused: ${r.error}`, 1) : done(`${r.message}; agree each in the Plan panel or with \`plan agree\``);
  }
  return done(`unknown software subcommand: ${sub}\n\n${HELP}`, 2);
}
