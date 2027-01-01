// WHAT A SESSION WAS BLOCKED ON, and the lesson when it clears (moved out of
// hooks.mjs, 2026-12-29, to keep that file under 500 lines).
import { appendLesson, fileDiff, offenderFile } from "./lessons.mjs";

/** Record a LESSON for every blocked violation that no longer shows. */
export function settlePending(absRoot, state, now, textById, sessionId) {
  const pending = state.pendingBlocks ?? {};
  const live = new Set(now.map((f) => f.key));
  for (const [key, p] of Object.entries(pending)) {
    if (live.has(key)) continue;
    const file = offenderFile(p.offender);
    appendLesson(absRoot, {
      at: new Date().toISOString(), session: sessionId ?? null, ruleId: p.id, ruleText: textById.get(p.id) ?? null,
      check: p.described, offender: p.offender, file, reason: p.reason, blockedAt: p.at,
      diff: file ? fileDiff(absRoot, file) : null,
      note: "the diff is the whole working-tree change to the file when the rule cleared, not only the fix",
    });
    delete pending[key];
  }
  state.pendingBlocks = pending;
}

/** These findings blocked: remember them until they clear. */
export function remember(state, gating) {
  const pending = state.pendingBlocks ?? {};
  for (const f of gating) pending[f.key] ??= { id: f.id, described: f.described, offender: f.offender, reason: f.reason, at: new Date().toISOString() };
  state.pendingBlocks = pending;
}
