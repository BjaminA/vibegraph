// `plan scope …` (2026-10-27, PLAN-M-PLANFLOW C1): the plan scope, agreed
// before a roadmap (Ben: "scope should be agreed before the roadmap"). `show`,
// `add`, `edit` and the decisions are zero tokens; `draft` SPENDS TOKENS (one
// model call, over the same facts the viewer's draft reads). A person agrees
// or drops lines: refused when Claude Code runs it (main.mjs, actor.mjs). A
// line added or edited from Claude Code is recorded as a proposal.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { cacheDirFor } from "../cache_dir.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { loadScope, saveScope, proposeScope, decideScope, addScopeLine, editScopeLine, scopeWithStaleness } from "../../src/server/plan_scope_store.ts";
import { scopeFacts, buildScopePrompt, parseScopeReply } from "../../src/server/plan_scope_draft.ts";
import { formatScopeMd } from "../../src/server/plan_scope_render.ts";
import { scopeState, SCOPE_KINDS } from "../../src/shared/plan_scope_types.ts";
import { personName } from "../../src/server/person.ts";
import { decider, isLifted } from "./autonomous.mjs";
import { spawnClassifier } from "./classify.mjs";
import { actorOf } from "./actor.mjs";
import { cliPath } from "./winpath.mjs";
import { givenRootFlag } from "./root_arg.mjs";

export const PLAN_SCOPE_USAGE = `plan scope [show] [--stale] [--json] | draft [--guidance "<text>"] [--dry-run] [--reply <f>] | agree|drop <line|all> | add <${SCOPE_KINDS.join("|")}> "<text>" [--plan <id,…>] | edit <line> "<text>"`;

const HELP = `usage: vibegraph-knowledge ${PLAN_SCOPE_USAGE} [--root <dir>] [--as agent]

  The plan scope (.vibegraph/plan-scope.json) says what this work builds (in), what it does not (out), what
  done means (done-when) and what it assumes. A roadmap is drafted only once it is agreed.

  show [--stale] [--json]     the scope; --stale also marks lines whose citations changed (reads the code)
  draft                       SPENDS TOKENS: one model call over what VibeGraph holds (the plan, ratified specs,
                              stated rules and groups, the map, the docs, the description); lines land PROPOSED
                              (--guidance, --dry-run prints the prompt, --reply re-reads a saved reply, --model)
  agree <line|all>            a person agrees a proposed line (or every one)
  drop <line|all>             a person drops a line (kept for the record)
  add <kind> "<text>"         a line of your own: agreed as written; from Claude Code, or with --as agent, PROPOSED
  edit <line> "<text>"        change a line's text, the same way`;

/** The derived map, or null when the project has no code to map yet. */
function mapOf(root) {
  try {
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    return archModelForEnvelope(envelope, buildStackIndex(envelope, root), buildCrossingIndex(envelope), root);
  } catch { return null; }
}

export function runPlanScope(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, stale: { type: "boolean" }, as: { type: "string" }, plan: { type: "string" },
      guidance: { type: "string" }, "dry-run": { type: "boolean" }, reply: { type: "string" }, model: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\n\n${HELP}\n` }; }
  const [sub = "show", ...rest] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const save = (r) => {
    if (!r.scope) return done(`refused: ${r.error}`, 1);
    saveScope(root, r.scope);
    const s = scopeState(r.scope);
    return done(`${r.detail}; the plan scope is ${s.state === "agreed" ? "agreed: a roadmap may be drafted" : `not agreed yet (${s.blocks})`}`);
  };
  // Claude Code running this is a model, whatever it asks for (actor.mjs)
  const as = parsed.values.as === "agent" || actorOf() === "agent" ? "agent" : "person";
  const by = { who: as === "person" ? personName(root) : "an agent", via: "terminal", as };

  if (sub === "help" || sub === "--help") return done(HELP);
  if (sub === "show") {
    let scope = loadScope(root);
    if (scope && parsed.values.stale) { const m = mapOf(root); scope = scopeWithStaleness(scope, scopeFacts(root, m).facts); }
    return done(parsed.values.json ? JSON.stringify({ ...scopeState(scope), scope }, null, 2) : formatScopeMd(scope));
  }
  if (sub === "agree" || sub === "drop") {
    const scope = loadScope(root);
    if (!scope) return done("no plan scope yet: `plan scope draft` or `plan scope add`", 1);
    if (!rest[0]) return done(`plan scope ${sub} <line|all>`, 2);
    return save(decideScope(scope, rest[0], sub, isLifted() ? decider(root) : { who: by.who, via: "terminal" }));
  }
  if (sub === "add") return save(addScopeLine(loadScope(root), { kind: rest[0], text: rest.slice(1).join(" "), plan: parsed.values.plan?.split(",").map((s) => s.trim()).filter(Boolean) }, by));
  if (sub === "edit") {
    const scope = loadScope(root);
    if (!scope) return done("no plan scope yet", 1);
    return save(editScopeLine(scope, rest[0] ?? "", rest.slice(1).join(" "), by));
  }
  if (sub === "draft") {
    const scope = loadScope(root);
    const { facts, plan, extra } = scopeFacts(root, mapOf(root));
    const prompt = buildScopePrompt(facts, extra, plan, scope, parsed.values.guidance);
    if (parsed.values["dry-run"]) return done(`(dry run: nothing spent, nothing saved)\n\n${prompt}`);
    let reply;
    let label = parsed.values.model ?? "a saved reply";
    if (parsed.values.reply) reply = readFileSync(resolve(parsed.values.reply), "utf-8");
    else {
      const r = spawnClassifier({ prompt, model: parsed.values.model, cwd: root });
      if (!r.ok) return done(`the model could not be run: ${r.error}`, 3);
      reply = r.text;
      label = r.model ?? label;
    }
    const out = parseScopeReply(reply, facts, plan, { model: label, agreed: scope?.lines });
    if (!out.draft) {
      if (parsed.values.reply) return done(`refused: ${out.error}`, 1);
      // a refused reply is KEPT, with the command that re-reads it for nothing
      const file = join(cacheDirFor(root), "plan-replies", "scope.txt");
      try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, reply); } catch { return done(`refused: ${out.error}`, 1); }
      return done(`refused: ${out.error}\nthe reply is kept: ${file}\nre-read it without spending: vibegraph-knowledge plan scope draft ${givenRootFlag()}--reply ${file}`, 1);
    }
    const next = proposeScope(scope, out.draft);
    saveScope(root, next);
    const inferred = out.draft.lines.filter((l) => !l.cites.length).length;
    return done([`${out.draft.lines.length} line(s) proposed${inferred ? ` (${inferred} INFERRED)` : ""}${out.draft.refused.length ? `, ${out.draft.refused.length} refused` : ""}; a person agrees each: \`plan scope agree <line|all>\` or the viewer's roadmap panel`, "", formatScopeMd(next)].join("\n"));
  }
  return done(HELP, 2);
}
