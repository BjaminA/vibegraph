// `vibegraph autonomous` and the lift (2026-11-11, bench h014). With the
// project's autonomous mode on (src/server/autonomy.ts), a person's step that
// Claude runs is let through, stamped as the agent's, and logged; with it off,
// nothing here changes anything (main.mjs refuses exactly as before).
//
// The one rule for every decision a command records: `decider(root)` answers
// who decided and through which door. A lifted step is the agent through
// "autonomous"; anything else is the person in a terminal, as it always was.

import { statSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { autonomyState, logAutonomous, modeFileId, readAutonomyLog, registerLiftProbe, setAutonomousMode, staysPersons } from "../../src/server/autonomy.ts";
import { withdrawAgentRatifications } from "../../src/server/constraint_edit.ts";
import { loadConstraints } from "../../src/server/constraint_store.ts";
import { personName } from "../../src/server/person.ts";
import { loadPlan } from "../../src/server/plan_store.ts";
import { planBacklog } from "../../src/server/plan_review.ts";
import { sessionOrigin } from "./session_origin.mjs";

const LIFTED_ENV = "VG_AUTONOMOUS_STEP";

/** The mode file must predate the session by this much: a session's start is
 *  read from the process table in clock ticks (10 ms) against uptime, so its
 *  error is a few ticks; a person turns the mode on seconds before a session. */
const BEFORE_SESSION_MS = 50;

/** The session this process runs under, read once: the process tree does not
 *  change under a running command, and every message asks. */
let originMemo;
const thisOrigin = () => (originMemo === undefined ? (originMemo = { v: sessionOrigin() }) : originMemo).v;

/** May the mode lift a step for the session this command runs under? Fails
 *  closed, with the reason: the mode must be on (the file and the grant
 *  `autonomous on` wrote), a session must be found above this command, and
 *  the mode must have been turned on before that session began, so a session
 *  can never turn it on for itself. `origin` is for tests (sessionOrigin()). */
export function liftCheck(root, ...given) {
  // an origin passed as `undefined` means "cannot tell" (Windows), not "find it"
  const origin = given.length ? given[0] : thisOrigin();
  const state = autonomyState(root);
  if (!state.on) return { ok: false, reason: state.unconfirmed ? "the autonomous mode file was not written by `autonomous on` (or was changed after it), so the mode is off" : "autonomous mode is off" };
  if (origin === undefined) return { ok: false, reason: "this platform cannot tell which session runs the command, so autonomous mode lifts nothing here" };
  if (origin === null) return { ok: false, reason: "no Claude Code session was found above this command, so autonomous mode lifts nothing for it" };
  const id = modeFileId(root);
  if (!id || id.ctimeMs >= origin.startMs - BEFORE_SESSION_MS) return { ok: false, reason: "autonomous mode was turned on after this Claude Code session started, and a session cannot turn it on for itself (turn it on before you start the session)" };
  return { ok: true };
}

/** The project a step acts on, where its mode is read and its lift logged
 *  (2026-12-08). Each command parses its own root, so this is the one rule for
 *  the lift: the last argument that is an existing directory, else the folder
 *  the command runs in (`--root` has already changed into it). Read at the
 *  command's folder, a step on another project was decided by the WRONG mode:
 *  a project turned on lifted steps aimed at one left off. */
export function stepRoot(args, cwd = process.cwd()) {
  for (let i = args.length - 1; i >= 0; i--) {
    const a = args[i];
    if (typeof a !== "string" || a.startsWith("-")) continue;
    const p = path.resolve(cwd, a);
    try { if (statSync(p).isDirectory()) return p; } catch { /* not a path */ }
  }
  return cwd;
}

/** What the mode means for this command, said once for setup, status and the
 *  messages (2026-12-21, field report): `enabledByOwner` = a person turned it
 *  on; `canDelegate` = it lifts steps for the session this command runs under;
 *  `limitation` = why not, when it is on and cannot. */
export function delegation(root, ...given) {
  const origin = given.length ? given[0] : thisOrigin();
  const enabledByOwner = autonomyState(root).on;
  const c = enabledByOwner ? liftCheck(root, origin) : { ok: false };
  return { enabledByOwner, canDelegate: enabledByOwner && c.ok, limitation: enabledByOwner && !c.ok ? c.reason : "" };
}

// every "is this the agent's step?" message in the CLI asks the real lift
registerLiftProbe((root) => liftCheck(root));

/** The person's step `step`, run where Claude Code's mark refused it: may it
 *  run as the agent's? Only with the mode on for this session (liftCheck) and
 *  a step that may be lifted. */
export function autonomousLift(step, root, env = process.env, origin = thisOrigin()) {
  if (!step || staysPersons(step) || !liftCheck(root, origin).ok) return false;
  env[LIFTED_ENV] = step;
  return true;
}

/** Why the mode did not lift a step, when the project's file says on: added to
 *  the refusal so the reader knows the mode was seen and refused. */
export function liftRefusal(step, root, origin = thisOrigin()) {
  if (!step || staysPersons(step)) return null;
  const s = autonomyState(root);
  if (!s.on && !s.unconfirmed) return null;
  const c = liftCheck(root, origin);
  return c.ok ? null : c.reason;
}

/** `autonomous on|off` from inside a Claude Code session: refused, whatever the
 *  command's own environment says (the process tree decides, session_origin.mjs). */
const IN_SESSION = "autonomous mode is set from a terminal outside any Claude Code session, and the session started after; this command runs inside one";

/** Who decided and through which door, for a decision a command records. */
export function decider(root, env = process.env) {
  return env[LIFTED_ENV] ? { who: "agent", via: "autonomous" } : { who: personName(root), via: "terminal" };
}

/** Is this command a lifted step (the agent deciding in autonomous mode)? */
export const isLifted = (env = process.env) => !!env[LIFTED_ENV];

/** The `{ who }` alone, for the records that never said through which door:
 *  with the mode off they read exactly as before. */
export const whoOnly = (d) => (d.via === "autonomous" ? d : { who: d.who });

/** A lifted step that succeeded is logged for the after-the-fact review. */
export function afterLift(out, step, root, argv) {
  const log = (code) => { if (code === 0) { try { logAutonomous(root, step, argv); } catch { /* the step stands; the log is best-effort */ } } return code; };
  return out && typeof out.then === "function" ? out.then(log) : log(out);
}

export const AUTONOMOUS_USAGE = `autonomous [status|on|off|report] [<root>] [--keep-ratified] [--json]
                                  autonomous mode, off until you turn it on: with it on, Claude may take the steps that
                                  decide what is stated (ratify rules, specs, groups, the Brief, the plan scope; agree
                                  stores; trust documents), each stamped as the agent's and logged, and its plan items
                                  land AGREED (marked as the agent's) instead of waiting for you: nothing waits on you;
                                  you may reject or edit any of it later (\`plan review\` lists them). The plan is the
                                  agent's too: its objective, starting, closing or reopening it, its questions, and
                                  promoting a planned rule (agent-stated, agent-ratified). on / off are a person's
                                  steps, taken in a terminal outside any Claude Code session; the mode lifts steps
                                  only for a session started after it was turned on, so a session cannot turn it on
                                  for itself. off takes the
                                  agent's rule ratifications back (they wait for a person again) unless --keep-ratified.
                                  report: everything the agent decided, for a review after the fact
                                  The agent may add and tighten what constrains it, never loosen it: a rule in force
                                  (yours or agent-ratified) is changed, waived or removed only by you. So a wrong rule
                                  the agent ratifies during setup stays, and can block it, until you remove it.`;

export function runAutonomous(args, ...given) {
  const origin = given.length ? given[0] : thisOrigin();
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" }, "keep-ratified": { type: "boolean" } } }); }
  catch (e) { return { exitCode: 2, text: `${e.message}\n\nusage: vibegraph-knowledge ${AUTONOMOUS_USAGE}\n` }; }
  const [sub = "status", where] = parsed.positionals;
  const root = where ?? process.cwd();
  const state = autonomyState(root);
  if ((sub === "on" || sub === "off") && origin) return { exitCode: 1, text: `refused: \`autonomous ${sub}\` — ${IN_SESSION}.\n` };
  if (sub === "on") {
    setAutonomousMode(root, true, personName(root));
    return { exitCode: 0, text: "autonomous mode is ON: in a Claude Code session started from now on, Claude may ratify and agree what is stated, stamped as the agent's and logged in .vibegraph/autonomous-log.jsonl (`autonomous report`). It may add and tighten what constrains it, never loosen it: a rule in force is changed, waived or removed only by you, so a wrong rule it ratifies (most are written during setup) stays and can block it until you remove it; read `autonomous report` soon after. Removing what is in force, the hooks, a GitHub grant, the run recorder and this mode stay yours.\n" };
  }
  if (sub === "off") {
    const withdrawn = parsed.values["keep-ratified"] ? [] : withdrawAgentRatifications(root);
    setAutonomousMode(root, false, personName(root));
    return { exitCode: 0, text: `autonomous mode is OFF.${withdrawn.length ? ` The agent's ratification of ${withdrawn.join(", ")} is withdrawn: those rules wait for you again (constraints ratify <id>), advice until then.` : ""}\n` };
  }
  if (sub === "status") {
    // run inside an agent session (or where none can be found), say what the mode does for it
    const here = state.on && origin !== null ? liftCheck(root, origin) : null;
    const forThis = here ? (here.ok ? "; this session may take the lifted steps" : `; it lifts nothing for this command: ${here.reason}`) : "";
    if (state.on) return { exitCode: 0, text: `autonomous mode is ON${state.by ? `, turned on by ${state.by}` : ""}${state.at ? ` at ${state.at}` : ""}; it lifts steps only for a Claude Code session started after that${forThis}\n` };
  }
  if (sub === "status") return { exitCode: 0, text: state.unconfirmed ? "autonomous mode is off: .vibegraph/autonomous.json says on, but `autonomous on` did not write it (or it changed since)\n" : "autonomous mode is off\n" };
  if (sub === "report") {
    const log = readAutonomyLog(root);
    const rules = loadConstraints(root).filter((c) => c.ratified);
    if (parsed.values.json) return { exitCode: 0, text: JSON.stringify({ mode: state, log, rulesRatifiedByAgent: rules.map((c) => ({ id: c.id, text: c.text, at: c.ratified.at, check: !!(c.check || c.checks?.length), cite: c.cite ?? null })) }, null, 2) + "\n" };
    const lines = [`Autonomous decisions in ${root} (mode ${state.on ? "on" : "off"}): ${log.length} step(s) the agent took.`, ""];
    for (const e of log) lines.push(`${e.at}  ${e.step}  — ${e.argv.join(" ")}`);
    lines.push("", `Rules in force on the agent's ratification: ${rules.length}`);
    for (const c of rules) lines.push(`  ${c.id}  ${c.check || c.checks?.length ? "[checked] " : ""}${c.text}${c.cite ? `  (from ${c.cite.file}:${c.cite.line})` : ""}`);
    // 2026-12-08: the plan items the agent agreed (plan_ops.ts)
    const plan = (() => { try { return loadPlan(root); } catch { return null; } })();
    const planAgreed = plan ? planBacklog(plan).agentAgreed : [];
    lines.push("", `Plan items the agent agreed: ${planAgreed.length}${planAgreed.length ? ` (${planAgreed.slice(0, 8).map((p) => `${p.section}:${p.id}`).join(", ")}${planAgreed.length > 8 ? ", …" : ""}; \`plan review\` lists each, \`plan review --reject <section:id>\` takes one back)` : ""}`);
    lines.push("", "Review is yours and optional: `constraints remove <id>` takes a rule out; `autonomous off` hands every agent ratification back to you.",
      "The agent cannot loosen a rule in force, its own included: a wrong one above blocks it until you remove it.");
    return { exitCode: 0, text: lines.join("\n") + "\n" };
  }
  return { exitCode: 2, text: `usage: vibegraph-knowledge ${AUTONOMOUS_USAGE}\n` };
}
