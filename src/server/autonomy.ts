// AUTONOMOUS MODE (2026-11-11, bench h014). Off by default. A person turns it
// on for a project (`vibegraph autonomous on`), and from then the steps that
// decide what is stated (ratify a rule, a spec, groups, the Brief, the plan
// scope; agree stores; trust documents) may be taken by the agent through the
// normal commands. Each such decision is stamped as the agent's (who "agent",
// via "autonomous"), never a person's, and logged here for a person to review
// in bulk afterwards. Review is optional and after the fact, not a gate.
//
// The flag lives in .vibegraph/autonomous.json; the log in
// .vibegraph/autonomous-log.jsonl. Only fs and path (and the cache resolver):
// the CLI and the server read the same answer.
//
// 2026-11-13 (PR #24): the flag is a file the agent can write, so the file
// alone is not the mode. `autonomous on` also records a GRANT outside the
// project (the cache), naming the file's inode and change time; a mode file
// the grant does not name (a direct write, or an edit after `on`) is off.
// When the mode lifts a step, the CLI also checks the file was turned on
// BEFORE the session asking began (scripts/cli/autonomous.mjs liftCheck), so
// a session cannot turn it on for itself.
//
// 2026-12-08: with the mode on, an agent's plan edits land agreed too, with no
// review queue (plan_ops.ts); a person may still reject or edit any of them.

import fs from "node:fs";
import path from "node:path";
import { cacheDirFor } from "../../scripts/cache_dir.mjs";
import { inAgentSession } from "../shared/agent_session.ts";

export const MODE_FILE = path.join(".vibegraph", "autonomous.json");
export const AUTONOMY_LOG = path.join(".vibegraph", "autonomous-log.jsonl");
const GRANT = "autonomy-grant.json";

/** Who turned the mode on, and when: the delegation every agent decision rests on.
 *  `unconfirmed`: the file says on, but `autonomous on` did not write it. */
export interface AutonomyState { on: boolean; by?: string; at?: string; unconfirmed?: true }

/** The mode file's identity: inode and change time, both exact (nanoseconds). */
export function modeFileId(root: string): { ino: string; ctimeNs: string; ctimeMs: number } | null {
  try {
    const s = fs.statSync(path.join(root, MODE_FILE), { bigint: true });
    return { ino: String(s.ino), ctimeNs: String(s.ctimeNs), ctimeMs: Number(s.ctimeNs / 1000000n) };
  } catch { return null; }
}

const grantFile = (root: string): string => path.join(cacheDirFor(path.resolve(root)), GRANT);

/** Does the grant `autonomous on` wrote name the mode file as it is now? */
export function grantMatches(root: string): boolean {
  const id = modeFileId(root);
  if (!id) return false;
  try {
    const g = JSON.parse(fs.readFileSync(grantFile(root), "utf-8"));
    return g?.ino === id.ino && g?.ctimeNs === id.ctimeNs;
  } catch { return false; }
}

function readModeFile(root: string): Record<string, unknown> | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, MODE_FILE), "utf-8"));
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  } catch { return null; }
}

/** The mode as the project states it: on only when the file says `on: true`
 *  AND the grant names it. */
export function autonomyState(root: string): AutonomyState {
  const c = readModeFile(root);
  if (!c || c.on !== true) return { on: false };
  const by = typeof c.by === "string" ? c.by : undefined;
  const at = typeof c.at === "string" ? c.at : undefined;
  const who = { ...(by ? { by } : {}), ...(at ? { at } : {}) };
  return grantMatches(root) ? { on: true, ...who } : { on: false, unconfirmed: true, ...who };
}

export const autonomousMode = (root: string): boolean => autonomyState(root).on;

/** Turn the mode on (the file, then the grant naming it) or off (both gone).
 *  The caller decides who may: the CLI refuses it inside a session. */
export function setAutonomousMode(root: string, on: boolean, by: string, now: Date = new Date()): void {
  const file = path.join(root, MODE_FILE);
  const grant = grantFile(root);
  if (!on) {
    fs.rmSync(file, { force: true });
    fs.rmSync(grant, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(file, { force: true }); // a new inode: no grant ever names an older file
  fs.writeFileSync(file, JSON.stringify({ on: true, by, at: now.toISOString() }, null, 2) + "\n");
  const id = modeFileId(root);
  fs.mkdirSync(path.dirname(grant), { recursive: true });
  fs.writeFileSync(grant, JSON.stringify({ ino: id?.ino, ctimeNs: id?.ctimeNs }) + "\n");
}

export interface AutonomyLogEntry { at: string; step: string; argv: string[] }

export function logAutonomous(root: string, step: string, argv: readonly string[], now: Date = new Date()): void {
  const file = path.join(root, AUTONOMY_LOG);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ at: now.toISOString(), step, argv: [...argv] }) + "\n");
}

export function readAutonomyLog(root: string): AutonomyLogEntry[] {
  let text = "";
  try { text = fs.readFileSync(path.join(root, AUTONOMY_LOG), "utf-8"); } catch { return []; }
  const out: AutonomyLogEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (typeof e.at === "string" && typeof e.step === "string" && Array.isArray(e.argv)) out.push({ at: e.at, step: e.step, argv: e.argv.map(String) });
    } catch { /* a torn line is skipped, the rest still read */ }
  }
  return out;
}

/** A skill the agent ratifies in autonomous mode: a model's ratification,
 *  delegated by the person who turned the mode on (the 2026-09-21 ruling's
 *  shape, so every injected prompt carries its caveat). */
export function autonomousSkillRatifier(root: string): { kind: "model"; model: string; delegatedBy: { source: "human"; id: string; at: string } } {
  const s = autonomyState(root);
  return { kind: "model", model: "the agent (autonomous mode)", delegatedBy: { source: "human", id: `autonomous mode${s.by ? `, turned on by ${s.by}` : ""}`, at: s.at ?? new Date().toISOString() } };
}

/** An agent's command, in its own session (Claude Code, Codex), on a project in autonomous
 *  mode: the agent IS the model. A token step then starts no second Claude
 *  (whose cost the session never sees, and which has a login of its own to
 *  lack); it prints its prompt and takes the agent's reply through the same
 *  checks (`--dry-run`, then `--reply`). With the mode off, false. */
export function agentAnswersItself(root: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return !!root && inAgentSession(env) && autonomousMode(root);
}

/** For the WORDS a command prints about who decides: the agent's own
 *  session in autonomous mode, AND the lift holds for it (see the probe
 *  below). The token route above stays on the mode file: answering its own
 *  prompt decides nothing, it only saves a second Claude. */
export function inSessionAutonomous(root: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return agentAnswersItself(root, env) && (liftProbe ? liftProbe(root as string).ok : true);
}

/** 2026-12-21 (field report, Windows): the words a command prints must say
 *  what the lift will DO. The mode file being on is not enough: the lift also
 *  needs a session found above the command and started after the mode was
 *  turned on (scripts/cli/autonomous.mjs liftCheck). On Windows the session
 *  cannot be found, so setup told the agent to take steps every command then
 *  refused. The CLI registers its check here; the server, which has no
 *  session above it, registers none and keeps the mode file's answer. */
export type LiftProbe = (root: string) => { ok: boolean; reason?: string };
let liftProbe: LiftProbe | null = null;
export function registerLiftProbe(probe: LiftProbe | null): void { liftProbe = probe; }

export const IN_SESSION_ROUTE = "autonomous mode, in the agent's own session: you are the model, so VibeGraph starts no second Claude. "
  + "Run this same command again with --dry-run and save what it prints to a file outside the project (it is the prompt), "
  + "answer that prompt yourself in the format it asks for and save the answer to a file, then run the same command with "
  + "--reply <that file>. Your reply passes the same checks a model's would.";

/** Words for who decides what an agent proposed, in a message the reader
 *  acts on: `person` with the mode off (exactly what the message said before),
 *  `agent` with it on. Every runtime message that says a person must decide a
 *  step the mode lifts goes through here (test:autonomous-words holds every
 *  such line to it, or to a reason it stays a person's). */
export const whoDecidesText = (auto: boolean, person: string, agent: string): string => (auto ? agent : person);

/** The person's steps that stay a person's even with the mode on: taking
 *  down or loosening what is already in force (or the checks themselves), a
 *  person's GitHub login, running the project's code, and the mode itself.
 *  Since 2026-12-08 the plan's items are the agent's to agree; since
 *  2026-12-21 (Ben: "the llm to have full control on planning and writing
 *  these rules … then once in there, work with it until we have a review")
 *  the plan's own steps are too: starting, closing and reopening it, its
 *  objective, its questions, and promoting a planned rule (which lands
 *  agent-stated and agent-ratified, plan_promote.ts). */
export function staysPersons(step: string): boolean {
  return /\b(remove|waive|restore|grant)\b|--remove|^trace\b|^autonomous\b/.test(step);
}

/** A whole command line (`vibegraph-knowledge constraints remove c3`) that
 *  stays a person's with the mode on: `staysPersons` on the step it runs.
 *  An inbox decision on the plan (items, decisions, sensor findings, a
 *  proposed objective) is the agent's in autonomous mode since 2026-12-21. */
export function staysPersonsCommand(run: string): boolean {
  return staysPersons(run.replace(/^\S*vibegraph(-knowledge)?\s+/, ""));
}
