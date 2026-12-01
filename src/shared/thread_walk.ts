// WHAT A THREAD EDGE MEANS TO A WALK (2026-10-30, a field review's §3.6: a
// page's loops "reached" fetch through `el`, a DOM helper that calls nothing).
// A fork arrow (M24) leaves from the last call placed before an `if`, and a
// called helper is ONE step node however many functions call it, so every
// `if` that follows a call to `el` hangs an arrow off `el`. The arrow says
// what runs next in the CALLER, not what `el` calls. A walk asking what a node
// reaches follows a conditional edge into an `if` arm only from a node whose
// own definition holds that `if` (the function's own step, or an enclosing
// arm); a call the helper makes is never lost, since it hangs off the
// helper's step by its own edge.
//
// And an edge the extractor marked `deferred` (a call in an inline callback
// that an event, a timer or a promise runs LATER: `on(btn, "click", () =>
// fetch())`) is what the callback does when it runs, not what its caller does
// now, so a walk asking what runs now does not follow it either.

export interface WalkEdge { kind: string; irSource?: string | null; deferred?: boolean }
export interface WalkNode { kind: string; irNodeId?: string | null }

/** Whether a walk from `from` may follow `e` to `to` when asking what `from` reaches now. */
export function walksInto(e: WalkEdge, from: WalkNode | undefined, to: WalkNode | undefined): boolean {
  if (e.kind === "flow" || e.deferred) return false;
  if (e.kind !== "conditional" || to?.kind !== "container" || !from || from.kind === "container") return true;
  const own = from.irNodeId;
  if (!own || !e.irSource) return true;
  return own === "module" || e.irSource === own || e.irSource.startsWith(`${own}/`);
}
