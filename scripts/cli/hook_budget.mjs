// A HOOK'S TIME BUDGET (2026-12-29). The coding agent
// kills a hook at the limit its own configuration states, and says nothing the
// session can act on. On a large project a first parse is longer than that
// limit, so every firing was killed, kept nothing and started again: no edit
// was ever checked and nobody was told.
//
// A hook now stops itself at three quarters of that limit. What it finished is
// kept (envelope_progress.mjs), so the next command continues from there. It
// says plainly that NOTHING was checked, never blocks, and leaves the session's
// record as it was, so the next firing checks the same edit.
//
// Limits, stated: the time counts from the start of this process, so an `npx`
// or `wsl.exe` in front of it is not counted. The budget covers reading the
// project; a stated `command` check at the stop hook has its own time limit.
// After an edit the stated rules are checked first, and the untrusted-input
// check, which only advises, is left out and said to be when the time is spent
// by then (../dataflow_cache.mjs). Once started, neither is stopped.

import { isOutOfTime, OutOfTime } from "../build_budget.mjs";
import { renderFindings } from "./hook_findings.mjs";

/** The part of the host's limit a hook uses: the rest is for the answer. */
export const BUDGET_SHARE = 0.75;

/** Milliseconds a hook of this event may take, or null for no limit. The
 *  host's limit is the one its hook entry is installed with (hosts/*.mjs). */
export function hookBudgetMs(event, host, env = process.env) {
  const own = Number(env.VG_HOOK_BUDGET_MS);
  if (env.VG_HOOK_BUDGET_MS && Number.isFinite(own) && own > 0) return own;
  const limit = host.hooks.specs.find((s) => s.event === event)?.timeout;
  return limit ? limit * 1000 * BUDGET_SHARE : null;
}

/** When this process has to stop, on the clock `Date.now` reads. */
export function hookDeadline(event, host, env = process.env) {
  const ms = hookBudgetMs(event, host, env);
  return ms === null ? null : Date.now() - process.uptime() * 1000 + ms;
}

/** The project is read, but is there time left to check it? */
export function checkTimeLeft({ deadline = null, now = Date.now } = {}) {
  if (deadline !== null && now() >= deadline) throw new OutOfTime("check");
}

const HOST_EVENT = { "session-start": "SessionStart", prompt: "UserPromptSubmit", "post-edit": "PostToolUse" };

/** The answer of a hook its budget stopped, or null when `e` is another
 *  failure. `trace` gets the log line. The stop hook has no field that reaches
 *  the session without blocking, so there the person is told and the session
 *  hears it at its next prompt (`ranOutNote`). */
export function outOfTimeAnswer(e, event, trace) {
  if (!isOutOfTime(e)) return null;
  trace.ranOut = e.stage;
  const next = process.env.VG_NO_CACHE === "1"
    ? "VG_NO_CACHE=1 keeps no work, so the next command starts again."
    : "The work it finished is kept: the next VibeGraph command continues from where it stopped.";
  const what = event === "stop" ? "This turn ends UNCHECKED: do not read it as a clean end." : "This is not a pass.";
  const text = `VibeGraph ran out of time at the ${event} hook (stopped at ${e.stage}), so NOTHING was checked this time. ${what} ${next} \`vibegraph check --uncommitted\` has no time limit.`;
  const hookEventName = HOST_EVENT[event];
  return { json: { systemMessage: text, ...(hookEventName ? { hookSpecificOutput: { hookEventName, additionalContext: text } } : {}) } };
}

/** A session whose first check ran out of time has no record of what the tree
 *  held before its edits. Its baseline is then taken late, and what breaks a
 *  rule at that moment is said, not silently recorded as already there. */
export function lateBaselineNote(state, now, textById) {
  if (!state.ranOut) return null;
  const broken = now.filter((f) => f.verdict === "violated");
  if (!broken.length) return null;
  return `VibeGraph ran out of time earlier in this session, so its baseline was taken only now. These rules are violated in the tree, and VibeGraph cannot say whether this session's edits did it. They will not be held against the session, so look at them now:\n${renderFindings(broken, textById)}`;
}

/** What an earlier stopped run left to say to the session, once: a baseline
 *  taken late, a turn that ended unchecked. Null when there is nothing. */
export function ranOutNote(event, state) {
  const notes = [];
  if (state.lateBaseline) notes.push(state.lateBaseline);
  delete state.lateBaseline;
  if (event === "prompt" && state.ranOut === "stop") {
    notes.push("VibeGraph ran out of time at the end of the last turn, so that turn's changes have NOT been checked yet. The next edit or the end of this turn checks them; `vibegraph check --uncommitted` does it now.");
    state.ranOut = "told";
  }
  return notes.join("\n\n") || null;
}
