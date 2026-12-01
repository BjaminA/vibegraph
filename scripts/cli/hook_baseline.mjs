// WHAT A SESSION IS HELD TO (2026-11-29, from a field report).
//
// The hooks hold a session to every finding its baseline did not have. The
// baseline was taken once, at the first prompt, so a finding that appeared for
// a reason other than an edit read as the session's doing:
//
//   - VibeGraph was upgraded during the session and the new version sees more
//     (0.58.3 read two imports 0.58.2 could not: the Stop hook then asked the
//     session, every turn, to fix code it had never touched);
//   - a rule was added or its check changed during the session, over code
//     that already broke it.
//
// The BASIS of a baseline is what it was computed with besides the source:
// the tool's version and each rule's checkable half. When the basis moves,
// the findings that the move explains join the baseline. Kept out, so nothing
// the session did is forgiven: a finding an earlier check of this session had
// already seen as new, and one already blocked and still waiting.
//
// Not covered, said here: the tree changed by someone else (a pull, another
// session) with the basis unmoved. That still reads as this session's.

const sig = (c) => JSON.stringify([c.check ?? null, c.checks ?? null, c.policy ?? null, c.scope ?? null]);

/** The basis right now: the tool version and one signature per rule. */
export function basisOf(constraints) {
  return { tool: process.env.VG_VERSION ?? null, rules: Object.fromEntries(constraints.map((c) => [c.id, sig(c)])) };
}

/** Move `state.baseline` when the basis moved. `now` is the findings of the
 *  check just run. Returns a note for the session, or null. */
export function absorbBasisChange(state, now, basis) {
  const prev = state.basis;
  state.basis = basis;
  if (!prev || !state.baseline) return null; // the first check of a session, or one from before this record
  const toolMoved = prev.tool !== basis.tool;
  const moved = new Set(Object.keys(basis.rules).filter((id) => prev.rules?.[id] !== basis.rules[id]));
  if (!toolMoved && !moved.size) return null;
  const base = new Set(state.baseline);
  const seen = new Set(state.lastKeys ?? state.baseline);
  const pending = state.pendingBlocks ?? {};
  const absorbed = now.filter((f) => !base.has(f.key) && !seen.has(f.key) && !pending[f.key] && (toolMoved || moved.has(f.id)));
  if (!absorbed.length) return null;
  state.baseline = [...state.baseline, ...absorbed.map((f) => f.key)];
  const ids = [...new Set(absorbed.map((f) => f.id))].join(", ");
  const why = toolMoved ? "VibeGraph was upgraded during this session and now reads more" : "a rule was added or changed during this session";
  return `VibeGraph: ${absorbed.length} finding(s) on ${ids} appeared because ${why}, not because of an edit. They are recorded as already there and do not hold this session; \`vibegraph check\` lists them for the person.`;
}
