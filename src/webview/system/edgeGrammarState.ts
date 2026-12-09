// Which channels of the edge grammar the map draws (PLAN-M-EXPLAIN E4). One
// small store outside React, because every edge reads it and the legend sets
// it; kept per browser in localStorage. All four are on until a person turns
// one off.

import { useSyncExternalStore } from "react";
import { CHANNELS, type ChannelName } from "../../shared/edge_grammar";

const KEY = "vg-edge-channels";
const listeners = new Set<() => void>();

function load(): ReadonlySet<ChannelName> {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return new Set(v.filter((x): x is ChannelName => (CHANNELS as string[]).includes(x)));
    }
  } catch { /* storage unavailable: the default stands */ }
  return new Set(CHANNELS);
}

let current = load();

export function setChannelOn(ch: ChannelName, on: boolean): void {
  const next = new Set(current);
  if (on) next.add(ch); else next.delete(ch);
  current = next;
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify([...next])); } catch { /* not kept, still applied */ }
  for (const l of listeners) l();
}

export function useEdgeChannels(): ReadonlySet<ChannelName> {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => current,
    () => current,
  );
}
