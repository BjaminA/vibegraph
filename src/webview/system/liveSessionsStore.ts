// The Claude Code sessions at work, as the page knows them (2026-10-27,
// src/server/live_sessions.ts): held outside any component, like the Agent
// Manager's run (hooked/runStore.ts), asked for on first use and after a
// reconnect, and replaced whenever the server says who is working.

import { useSyncExternalStore } from "react";
import { bridge, type ExtensionMessage } from "../types";
import type { LiveSession } from "../../server/live_sessions";

let sessions: LiveSession[] = [];
let listening = false;
const subscribers = new Set<() => void>();
const ask = () => bridge.postMessage({ type: "live-sessions-get" } as never);

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    if ((m as { type: string }).type !== "live-sessions") return;
    sessions = (m as unknown as { payload?: { sessions?: LiveSession[] } }).payload?.sessions ?? [];
    for (const s of subscribers) s();
  });
  bridge.onReconnect(ask);
  ask();
}

const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); return () => { subscribers.delete(cb); }; };

export function useLiveSessions(): LiveSession[] {
  return useSyncExternalStore(subscribe, () => sessions);
}
