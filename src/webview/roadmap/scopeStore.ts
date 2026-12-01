// The plan scope as the page knows it (2026-10-27, PLAN-M-PLANFLOW C1), held
// outside any component (the hooked/runStore.ts pattern): the roadmap panel
// draws it, and App reads it to chain "approve the architecture" into the
// scope's draft rather than a roadmap the server would refuse.

import { useSyncExternalStore } from "react";
import { bridge, type ExtensionMessage } from "../types";
import type { ScopeLine, ScopeStateName } from "../../shared/plan_scope_types";

export interface ScopeView {
  available?: boolean;
  state: ScopeStateName;
  lines: ScopeLine[];
  proposed: number;
  agreed: number;
  stale: number;
  blocks: string | null;
  claude?: boolean;
  drafted?: { model: string; at: string; refused: Array<{ item: string; reason: string }>; omitted: string[] } | null;
  /** the last operation's answer, and whether a draft is running */
  result?: { action: string; ok: boolean; error?: string; detail?: string } | null;
  drafting?: boolean;
}

let state: ScopeView = { state: "none", lines: [], proposed: 0, agreed: 0, stale: 0, blocks: null };
let listening = false;
const subscribers = new Set<() => void>();
const emit = () => { for (const s of subscribers) s(); };
const ask = () => bridge.postMessage({ type: "plan-scope-get" } as never);

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    const t = (m as { type: string }).type;
    const p = (m as unknown as { payload: any }).payload;
    if (t === "plan-scope-state") { state = { ...state, ...p, lines: p?.lines ?? [] }; emit(); }
    else if (t === "plan-scope-result") { state = { ...state, result: p, drafting: p?.action === "draft" ? false : state.drafting }; emit(); }
    // a cited line may have moved with the code: asked again after a pass, when there is a scope to mark
    else if (t === "project-update" && state.lines.length) ask();
  });
  bridge.onReconnect(ask);
  ask();
}

const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); return () => { subscribers.delete(cb); }; };
const snapshot = () => state;

export function usePlanScope(): ScopeView { return useSyncExternalStore(subscribe, snapshot); }
export function planScopeNow(): ScopeView { listen(); return state; }

/** The one model call: a draft of the scope's lines, stored PROPOSED. */
export function draftPlanScope(guidance?: string): void {
  listen();
  state = { ...state, drafting: true, result: null };
  emit();
  bridge.postMessage({ type: "plan-scope-draft", payload: guidance ? { guidance } : {} } as never);
}

/** A person's operation: agree / drop a line (or `all`), add one, edit one. */
export function scopeOp(payload: { op: "agree" | "drop" | "add" | "edit"; id?: string; kind?: string; text?: string }): void {
  listen();
  bridge.postMessage({ type: "plan-scope-op", payload } as never);
}
