// A test that acts as a PERSON clears every mark Claude Code puts on the
// commands it runs (2026-12-08). scripts/cli/actor.mjs reads two (isAgentRun):
// CLAUDECODE and CLAUDE_CODE_ENTRYPOINT. Tests that deleted only CLAUDECODE
// passed in a terminal and failed when a Claude Code session (or a hook it
// runs) ran them, because the session's CLAUDE_CODE_ENTRYPOINT still said
// "agent". The guard is right; this is where a test says which side it is on.
//
// A test that acts as an AGENT sets a mark itself, as before:
//   personEnv({ CLAUDECODE: "1" })   or   { ...process.env, CLAUDECODE: "1" }

// Whoever acts through the CLI may build an envelope, so it works in a folder of its own.
import "./private_tmp.mjs";

// 2026-12-19: and Codex's three (scripts/cli/hosts/codex.mjs)
export const AGENT_MARKS = ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CODEX_THREAD_ID", "CODEX_SESSION_ID", "CODEX_CI"];

/** This process acts as a person: Claude Code's marks removed from `env` (process.env by default). */
export function actAsPerson(env = process.env) {
  for (const k of AGENT_MARKS) delete env[k];
  return env;
}

/** The environment for a child that acts as a person: this process's, with
 *  Claude Code's marks removed, then `extra` (which may set a mark again). */
export function personEnv(extra = {}) {
  return { ...actAsPerson({ ...process.env }), ...extra };
}
