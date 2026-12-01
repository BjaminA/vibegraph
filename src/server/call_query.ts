// DOES IT CALL IT? YES, NO, OR NOT KNOWN (2026-11-04, the verdict contract,
// Phase 1: bench/hypotheses/h003-three-valued-queries.md).
//
// Verbs asked the facts a two-valued question, so "the linker did not resolve
// it" read as "it does not call it": calls-through's guard side, always-with
// and precedes' dominated (layer's imports answer the same way, in
// import_graph.ts). Each turned an unknown edge into a violation; the
// calibration found three such false positives in calls-through on outside
// repositories. These queries answer "unknown" where the facts cannot settle
// the edge, so a verb that asks has to say what it does with one.
//
// What makes an edge unknown, and nothing else:
// - an unlinked call whose name could be the definition: the label is the
//   name, or a dotted label ending in it (a re-export, a namespace import, an
//   attribute); the rule the target side already used (hiddenCandidates);
// - a resolved call into a project function that itself calls the definition,
//   or might: a wrapper, one hop, whose own paths this does not follow. Only
//   for a claim about what RUNS (always-with: every path calls it; precedes: a
//   call runs first). A claim about what a function ITSELF calls
//   (calls-through) asks with hops = 0, so a wrapper is the call known absent.
// Any other call is known not to be it.
//
// Pure over the facts; no fs.

import { callReaches } from "./check_targets.ts";

export type Answer = "yes" | "no" | "unknown";

export interface CallQueryFacts {
  references?: ReadonlyArray<{ fromFile: string; fromNodeId: string; toFile: string | null; toName: string }>;
  /** every call the linker did not resolve, with where it is written */
  externalCalls?: ReadonlyArray<{ file: string; label: string; nodeId: string; full?: string }>;
  /** the older list, with no node id: read only when externalCalls is absent */
  unresolved?: ReadonlyArray<{ file: string; label: string }>;
}

export interface Definition { name: string; file: string | null }

/** The outermost function a node id sits in (`module/f.fn/x.call` -> f): how
 *  the grammar names a caller. */
export function outerFunction(nodeId: string): string | null {
  const seg = nodeId.split("/").find((s) => s.endsWith(".fn"));
  return seg ? seg.slice(0, -3) : null;
}

/** Could an unlinked call spelled `label` be a call to `name`? */
export function couldBe(label: string, name: string): boolean {
  return !!label && (label === name || label.endsWith(`.${name}`));
}

const bareOf = (name: string) => name.split(".").pop() ?? name;

/** Is there an unlinked call in `file`, at a node `where` accepts, that could be `name`? */
function unlinkedCouldBe(facts: CallQueryFacts, file: string, where: (nodeId: string) => boolean, name: string): boolean {
  if (facts.externalCalls) {
    return facts.externalCalls.some((c) => c.file === file && where(c.nodeId) && (couldBe(c.label, name) || (!!c.full && couldBe(c.full, name))));
  }
  // no node ids: a candidate anywhere in the file is a candidate here
  return (facts.unresolved ?? []).some((u) => u.file === file && couldBe(u.label, name));
}

/** Does function `fn` of `file` call `def`? `hops`: how many wrappers deep to look. */
export function functionCalls(facts: CallQueryFacts, file: string, fn: string, def: Definition, hops = 1): Answer {
  const inFn = (f: string, id: string) => f === file && outerFunction(id) === fn;
  let wrapped = false;
  for (const r of facts.references ?? []) {
    if (!inFn(r.fromFile, r.fromNodeId)) continue;
    if (callReaches(r, def)) return "yes";
    if (hops > 0 && !wrapped && !(bareOf(r.toName) === fn && (r.toFile ?? r.fromFile) === file)) {
      wrapped = functionCalls(facts, r.toFile ?? r.fromFile, bareOf(r.toName), def, hops - 1) !== "no";
    }
  }
  if (unlinkedCouldBe(facts, file, (id) => outerFunction(id) === fn, bareOf(def.name))) return "unknown";
  return wrapped ? "unknown" : "no";
}

/** Is the call node `nodeId` (written `label`) in `file` a call to `name`?
 *  Spelled as it = yes; linked to a project function that calls it or might,
 *  or unlinked with a label that could be it = unknown; otherwise no. */
export function callIs(facts: CallQueryFacts, file: string, nodeId: string, label: string, spelledIt: boolean, name: string): Answer {
  if (spelledIt) return "yes";
  const bare = bareOf(name);
  const def: Definition = { name: bare, file: null };
  const linked = (facts.references ?? []).filter((r) => r.fromFile === file && r.fromNodeId === nodeId);
  if (!linked.length) return couldBe(label, bare) ? "unknown" : "no";
  if (linked.some((r) => callReaches(r, def))) return "yes";
  return linked.some((r) => functionCalls(facts, r.toFile ?? r.fromFile, bareOf(r.toName), def, 0) !== "no") ? "unknown" : "no";
}
