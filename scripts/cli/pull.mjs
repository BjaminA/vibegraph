// `pull <tool>` (2026-11-05, bench/hypotheses/h006-tools-arm.md): what the push
// hooks would have sent, asked for. The bench's tools arm reaches VibeGraph
// through this (bench/mods/vibegraph-tools), so a tool result and a routed
// payload come from the same functions and are byte-comparable: if pull wins,
// it wins on the mechanism, not on returning more.
//
// Same content as `onPrompt` (hooks.mjs), with three things gone by design:
// the inline cap, the once-per-session record (every call starts from an empty
// state), and the routing by prompt (the argument is routed the way a prompt
// naming it would be). Rules have their own tool, so `threads` leaves them out
// of the thread block. Nothing here is sent unless a hook sends it; test:pull
// pins that both ways. Reads only: no state, no write.

import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { threadContexts } from "../thread_context.mjs";
import { projectFindings } from "../findings.mjs";
import { runConstraintChecks, formatCheckReport } from "./check.mjs";
import { archForPrompt } from "./arch_context.mjs";
import { directionForPrompt } from "./direction.mjs";
import { promptBriefLines, gapLinesForPrompt } from "./brief_context.mjs";
import { planForPrompt } from "./plan_context.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { applyRoutingBudget, buildRemitIndex, matchQuestion } from "../../src/server/thread_remit.ts";
import { scopeFirstOrder } from "./rule_block.mjs";
import { formatConstraintsBlock, loadConstraints, statedRules, statedScopeFiles } from "../../src/server/constraint_store.ts";
import { formatContractBlock } from "../../src/server/thread_contract.ts";
import { getThreadSkill, injectableSkillText } from "../../src/server/thread_skill_store.ts";
import { derivedPolicyClauses } from "../../src/server/policy_check.ts";
import { ratifiedSpecs } from "../../src/server/software_store.ts";
import { specHeadlines, specUsage } from "../../src/server/software_apply.ts";
import { findingsOn, formatFindingsBlock } from "../../src/shared/findings.ts";
import { aboutTests, entryRoles } from "../../src/shared/entry_roles.ts";

export const PULL_TOOLS = ["threads", "rules", "spec", "payload", "check", "plan"];
/** The prompt hook's own limit on routed threads. */
const ROUTED = 3;

/** The argument routed as a prompt naming it would be: backticks are how a
 *  prompt marks a token as code (`tokenizeQuestion`). An entry point's id
 *  names that thread outright. */
function routed(env, query) {
  const exact = env.threads.find((t) => t.entryPointId === query);
  if (exact) return { matches: [{ entryPointId: exact.entryPointId, qualifiedName: exact.seed?.qualifiedName ?? query, matchedOn: [`entry point ${query}`] }], more: [] };
  const roles = entryRoles(env.entryPoints ?? [], env.threads);
  const tests = aboutTests(query);
  const routable = env.threads.filter((t) => tests || roles.get(t.entryPointId) !== "test");
  const all = matchQuestion(query.includes("/") ? query : `\`${query}\``, buildRemitIndex(routable), { limit: 1000 });
  return { matches: all.slice(0, ROUTED), more: all.slice(ROUTED).map((m) => m.entryPointId) };
}

const moreLine = (more) => (more.length ? `(Also through it: ${more.length} more thread(s): ${more.slice(0, 12).join(", ")}${more.length > 12 ? ", …" : ""}. Ask for one by its entry point.)` : null);

/** The routed thread block of `onPrompt`, in its order, without rules. */
function threads({ absRoot, env, constraints }, { query }) {
  const { matches, more } = routed(env, String(query ?? ""));
  if (!matches.length) return `No thread goes through ${query}.`;
  const ctx = threadContexts(env, absRoot, constraints, { only: new Set(matches.map((m) => m.entryPointId)) });
  const candidates = matches.map((m) => {
    const c = ctx.byEntry.get(m.entryPointId);
    const res = c ? getThreadSkill(absRoot, m.entryPointId, c.stamp) : { exists: false };
    const text = res.exists ? injectableSkillText(res) : null;
    return {
      ...m, skillBody: text, sourceHash: text !== null && res.exists ? res.sourceHash : null,
      staleRatified: res.exists && res.status === "ratified" && res.stale && text === null,
      ...(!res.exists ? { skillState: "absent" } : res.status !== "ratified" ? { skillState: "draft" } : {}),
    };
  });
  const applied = applyRoutingBudget(candidates, new Map(), Infinity);
  const eps = applied.routed.map((r) => r.entryPointId);
  const state = {};
  const archFor = archForPrompt(absRoot, env, eps, state, constraints);
  const dirFor = directionForPrompt(absRoot, env, eps, state);
  let briefFor = [...promptBriefLines(absRoot, eps, state), ...gapLinesForPrompt(absRoot, env, eps, state)];
  const near = new Set(eps.flatMap((ep) => [ep, ...(ctx.byEntry.get(ep)?.contract?.crossThread?.reaches ?? [])]));
  const open = findingsOn(projectFindings(env, absRoot), near).filter((f) => f.severity !== "info" || f.subject.threads.some((t) => eps.includes(t))).slice(0, 8);
  const out = [];
  const findingsText = formatFindingsBlock(open);
  if (findingsText) out.push(findingsText);
  for (const r of applied.routed) {
    const c = ctx.byEntry.get(r.entryPointId);
    const parts = [`### Thread ${r.qualifiedName} (entry point ${r.entryPointId}) — matched on ${r.matchedOn.join(", ")}`];
    parts.push(...[archFor(r.entryPointId), dirFor(r.entryPointId)].filter(Boolean));
    if (briefFor.length) { parts.push(briefFor.join("\n")); briefFor = []; }
    if (r.skill) parts.push(`## Ratified thread skill\n${r.skill}`);
    else if (r.skillOmitted === "stale") parts.push("(Its ratified skill is STALE — the thread changed since it was ratified — and is withheld.)");
    else if (r.skillMissing) parts.push(`(No ratified skill for this thread: ${r.skillMissing === "draft" ? "a draft awaits ratification" : "none drafted"}.)`);
    if (c) parts.push(formatContractBlock(c.contract));
    out.push(parts.join("\n"));
  }
  const m = moreLine(more);
  if (m) out.push(m);
  return out.join("\n\n");
}

/** The session-start line for a rule: id, kind, text, checks (orientation.mjs).
 *  Repeated, not imported: it is built inline there, and test:pull pins the two
 *  byte for byte. The prompt hook's line has the reason and no verb. */
function checkedLine(c, files) {
  const checks = [...(c.checks ?? []), ...(c.check ? [c.check] : [])].map((x) => x?.rule).filter(Boolean);
  if (derivedPolicyClauses(c, files).length) checks.push(`policy ${c.policy.rule}`);
  const who = c.source && c.source !== "human" ? ` · ${c.source}-stated` : "";
  const text = c.text.length > 240 ? `${c.text.slice(0, 237)}…` : c.text;
  return `- [${c.id} · ${c.kind}${who}] ${text}${checks.length ? ` (checked: ${checks.join(", ")})` : ""}`;
}

/** The rules routed to the threads through a file, function or thread. */
function rules({ absRoot, env, constraints }, { query }) {
  const q = String(query ?? "");
  const { matches, more } = routed(env, q);
  const said = (list) => [formatConstraintsBlock(list, Infinity), ...statedRules(list).map((c) => checkedLine(c, env.files))].filter(Boolean).join("\n");
  if (!matches.length) {
    // h008: a rule that names the file in its scope applies to it whether or
    // not a thread walks it. Said as the session-start line, the one push
    // delivers for it, so pull still carries nothing push does not.
    const named = process.env.VG_PULL_SCOPE === "0" ? [] : statedRules(constraints).filter((c) => statedScopeFiles(c, [q]).length);
    if (named.some((c) => !c.scope?.all)) return `${named.map((c) => checkedLine(c, env.files)).join("\n")}\n(No thread VibeGraph traced goes through ${q}; these rules name it in their scope.)`;
    const global = constraints.filter((c) => c.scope?.all);
    return global.length ? `${said(global)}\n(This prompt named no code VibeGraph could route to a thread. Name a function or file to get its thread's contract and rules.)` : `No stated rule anchors to ${q}.`;
  }
  const ctx = threadContexts(env, absRoot, constraints, { only: new Set(matches.map((m) => m.entryPointId)) });
  const byId = new Map();
  for (const m of matches) for (const k of ctx.byEntry.get(m.entryPointId)?.routed ?? []) byId.set(k.id, k);
  const text = said(scopeFirstOrder([...byId.values()])) || `No stated rule anchors to ${q}.`;
  return [text, moreLine(more)].filter(Boolean).join("\n\n");
}

/** One ratified spec as the prompt hook sends it (`softwareForPrompt`): the
 *  calls listed are the thread's when one is named, else the project's. */
function spec({ absRoot, env }, { tool, thread }) {
  const s = ratifiedSpecs(absRoot).find((x) => x.tool === tool);
  if (!s) return `No ratified software spec for ${tool}.`;
  const t = thread ? routed(env, String(thread)).matches : [];
  const reached = new Set(t.length
    ? t.flatMap((m) => env.threads.find((x) => x.entryPointId === m.entryPointId)?.filesReached ?? [])
    : Object.keys(env.files));
  return specHeadlines(s, specUsage(s, env.files, reached).calls);
}

/** The contract lines naming a call site or boundary. No hook sends a key list:
 *  keys appear here only as far as the contract's literal call text shows them. */
function payload({ absRoot, env, constraints }, { query }) {
  const q = String(query ?? "");
  const { matches } = routed(env, q);
  const ctx = threadContexts(env, absRoot, constraints, matches.length ? { only: new Set(matches.map((m) => m.entryPointId)) } : {});
  const lines = new Set();
  for (const c of ctx.byEntry.values()) {
    for (const l of formatContractBlock(c.contract).split("\n")) if (l.startsWith("- ") && l.includes(q)) lines.add(l);
  }
  return lines.size ? [...lines].join("\n") : `No thread contract names ${q}.`;
}

/** The stated rules over the tree as it stands: `check --uncommitted`, as the
 *  post-edit hook runs it. Unverifiable is said as unverifiable. */
function check({ absRoot, loaded }) {
  return formatCheckReport(runConstraintChecks({ root: absRoot, loaded, uncommitted: true, commit: "working-tree" }));
}

function plan({ absRoot }) {
  return planForPrompt(absRoot, {}, Infinity) ?? "No open plan.";
}

const TOOLS = { threads, rules, spec, payload, check, plan };

/** One tool's text. `pipeline` as the hooks take it. */
export function pullTool(tool, input, { absRoot, pipeline }) {
  const fn = TOOLS[tool];
  if (!fn) throw new Error(`unknown pull tool ${tool}: ${PULL_TOOLS.join(", ")}`);
  const loaded = loadEnvelope(absRoot, null, pipeline ?? {}, { cache: true });
  const constraints = existsSync(join(absRoot, ".vibegraph", "constraints.json")) ? loadConstraints(absRoot) : [];
  return fn({ absRoot, loaded, env: loaded.envelope, constraints }, input ?? {});
}

/** `vibegraph pull <tool> [json input]`, from the project's root. */
export function cmdPull(args) {
  const [tool, json] = args;
  if (!PULL_TOOLS.includes(tool)) { process.stderr.write(`usage: pull <${PULL_TOOLS.join("|")}> [json input]\n`); return 2; }
  let input;
  try { input = json ? JSON.parse(json) : {}; } catch (e) { process.stderr.write(`pull: the input is not JSON: ${e.message}\n`); return 2; }
  const absRoot = resolve(process.cwd());
  process.stdout.write(`${pullTool(tool, input, { absRoot, pipeline: pipelineHere(absRoot) })}\n`);
  return 0;
}
