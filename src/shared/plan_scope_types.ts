// THE PLAN SCOPE (2026-10-27, PLAN-M-PLANFLOW C1): before a roadmap is
// drafted, what is IN scope, what is OUT, what "done" means and what the work
// ASSUMES. Drafted by one model call from what VibeGraph already holds (the
// facts a Brief is written from: the plan, ratified software specs, stated
// rules, stated groups, the topology, the map, the docs), every line citing
// what it was shown, and every line a person's to agree. A roadmap is drafted
// only once the scope is agreed (Ben, 2026-10-27: "scope should be agreed
// before the roadmap").
//
// Pure and webview-safe: the types, the limits and the state.

import type { DecisionDoor } from "./decision_door.ts";

export type ScopeKind = "in" | "out" | "done-when" | "assumes";
export const SCOPE_KINDS: readonly ScopeKind[] = ["in", "out", "done-when", "assumes"];
export const SCOPE_KIND_WORDS: Record<ScopeKind, string> = {
  in: "in scope", out: "out of scope", "done-when": "done when", assumes: "assumes",
};
export const SCOPE_LIMITS = { in: 10, out: 8, "done-when": 6, assumes: 6, text: 200, cites: 8, plan: 8 } as const;

export interface ScopeLine {
  /** s1, s2, … stable for the line's life */
  id: string;
  kind: ScopeKind;
  text: string;
  /** what the line rests on: ids the drafter was shown (none = INFERRED) */
  cites: string[];
  /** the planned items it is about, by plan id (an `out` line names what a
   *  stage must not build) */
  plan?: string[];
  status: "proposed" | "agreed" | "dropped";
  /** who wrote it: the drafting model, a person, or an agent through a door */
  by: "model" | "person" | "agent";
  at: string;
  /** the person who agreed it, and the door */
  who?: string;
  via?: DecisionDoor;
  /** citations the validator dropped (not shown) */
  dropped?: string[];
  /** set on read: cited items that changed since the line was written */
  stale?: string[];
  staleWhy?: string[];
}

export interface PlanScope {
  version: "1";
  lines: ScopeLine[];
  /** the last draft: by which model, when, and what its gate refused */
  drafted?: { model: string; at: string; refused: Array<{ item: string; reason: string }>; omitted: string[] };
  /** each citation's hash when it was cited (the Brief's scheme, brief_store citationChange) */
  scheme?: 2;
  hashes: Record<string, string>;
  basis?: Record<string, string>;
  codeHashes?: Record<string, { hash: string; names: string[] }>;
  anchors?: Record<string, { file: string; line: number; id?: string; hash: string; text: string }>;
  history: Array<{ at: string; who: string; via?: DecisionDoor; line: string; decision: "agree" | "drop" | "add" | "edit" }>;
}

export type ScopeStateName = "none" | "proposed" | "agreed";
export interface ScopeStateSummary {
  state: ScopeStateName;
  live: number;
  proposed: number;
  agreed: number;
  stale: number;
  /** why a roadmap may not be drafted yet; null once agreed */
  blocks: string | null;
}

/** Where the scope stands. Agreed = no line waits for a person and at least
 *  one agreed `in` line says what will be built. */
export function scopeState(scope: PlanScope | null): ScopeStateSummary {
  const live = (scope?.lines ?? []).filter((l) => l.status !== "dropped");
  const proposed = live.filter((l) => l.status === "proposed").length;
  const agreed = live.filter((l) => l.status === "agreed");
  const stale = live.filter((l) => l.stale?.length).length;
  const hasIn = agreed.some((l) => l.kind === "in");
  const state: ScopeStateName = !live.length ? "none" : proposed || !hasIn ? "proposed" : "agreed";
  const blocks = state === "agreed" ? null
    : !live.length ? "no plan scope yet: draft it, then agree each line"
    : proposed ? `${proposed} line${proposed === 1 ? "" : "s"} of the plan scope wait${proposed === 1 ? "s" : ""} for you to agree or drop`
    : "the plan scope has no agreed \"in\" line: say what will be built";
  return { state, live: live.length, proposed, agreed: agreed.length, stale, blocks };
}
