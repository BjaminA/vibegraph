// The Data lens's record (src/server/data_lens.ts), asked for only while the
// lens is open, and again after each re-derive (the server reads the disk at
// most every ten seconds). The dataLayoutStore pattern.

import { useSyncExternalStore } from "react";
import { bridge, type ExtensionMessage } from "../types";
import type { DataLens } from "../../server/data_lens";

let lens: DataLens | null = null;
let listening = false;
let queued: ReturnType<typeof setTimeout> | null = null;
const subscribers = new Set<() => void>();
const ask = () => bridge.postMessage({ type: "data-lens-get" } as never);
const askSoon = () => { if (queued) return; queued = setTimeout(() => { queued = null; if (subscribers.size) ask(); }, 500); };

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    const t = (m as { type: string }).type;
    if (t === "data-lens") {
      lens = (m as unknown as { payload?: { lens?: DataLens | null } }).payload?.lens ?? null;
      for (const s of subscribers) s();
    } else if (t === "project-update" || t === "project-patch") askSoon();
  });
  bridge.onReconnect(() => { if (subscribers.size) ask(); });
}

const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); ask(); return () => { subscribers.delete(cb); }; };
const idle = () => () => {};

/** The lens's record while `active`; null (and no request) otherwise. */
export function useDataLens(active: boolean): DataLens | null {
  return useSyncExternalStore(active ? subscribe : idle, () => (active ? lens : null));
}
