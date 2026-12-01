// The Agent Manager run as the page knows it, outside any component
// (2026-10-26, from field use: a run's conversation disappeared as if it had
// restarted and came back minutes later, while the session was working the
// whole time). The view kept the run in its own state, so anything that
// remounted it showed the start form until the server answered, and a full
// pass can keep the server from answering for a minute. Held here, a remount
// shows the last run at once; it is asked for again on mount and after a
// reconnect, and again when a run ends (the list of recent runs moves).

import { useSyncExternalStore } from "react";
import { bridge, type ExtensionMessage } from "../types";
import type { HookedRunPayload } from "../../shared/hooked_run_wire";

let state: HookedRunPayload = { run: null };
let listening = false;
const subscribers = new Set<() => void>();

const ask = () => bridge.postMessage({ type: "hooked-run-get" } as never);

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    if ((m as { type: string }).type !== "hooked-run") return;
    const p = (m as unknown as { payload: HookedRunPayload }).payload;
    const ended = state.run && p.run && state.run.id === p.run.id && state.run.status !== p.run.status && ["accepted", "rejected", "failed"].includes(p.run.status);
    state = {
      run: p.run ?? null,
      facts: p.facts ?? state.facts,
      recent: p.recent ?? state.recent,
      viewing: "viewing" in p ? p.viewing ?? null : state.viewing,
      ...(p.error ? { error: p.error } : {}),
    };
    for (const s of subscribers) s();
    if (ended) ask();
  });
  bridge.onReconnect(ask);
  ask();
}

const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); return () => { subscribers.delete(cb); }; };
const snapshot = () => state;

export function useHookedRun(): HookedRunPayload {
  return useSyncExternalStore(subscribe, snapshot);
}

/** Ask again (the view mounting: what moved while it was away). */
export function refreshHookedRun(): void { listen(); ask(); }

/** Open an earlier run read-only, or close it. */
export function openRun(id: string): void { bridge.postMessage({ type: "hooked-run-open", payload: { id } } as never); }
export function closeRun(): void {
  state = { ...state, viewing: null };
  for (const s of subscribers) s();
}
