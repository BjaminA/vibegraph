// PENDING: one look for "this is loading or changing" (2026-11-03, Ben:
// "employ modular animation once state is loading after interacting the node
// button or chip so user knows state is loading and or changing"). A survey of
// every button and chip on a node found none animated: a few swapped their
// label, several never cleared (a reply lost to a reconnect), and the chips
// that re-lay the graph (the remit badge, the nest badge, the rank level, the
// plan chip) did the work inside the render after the click, so nothing could
// paint between the click and the result.
//
// One vocabulary, three pieces:
//   - `pendingAttrs(on)`: the attributes the shared CSS reads (`data-pending`,
//     `aria-busy`); motion.css draws them, shown only after 150 ms so a quick
//     answer never flickers;
//   - a NODE's pending state, by key (`thread:<nodeId>`, `arch:<boxId>`): a
//     control on or about a node marks it (`useNodePending`), and the node card
//     reads it (`usePendingKey`) and breathes (`data-node-pending`);
//   - `useAfterPaint()`: for a click whose work is a synchronous re-layout,
//     the control shows pending, the browser paints it, THEN the work runs,
//     and the mark clears once the result has painted.
// A loop here is the state-driven exception the spinners already take: it is
// on only while real work is in flight, and clears on the answer, a reconnect
// (a reply sent to the old socket never arrives) or a reset.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { bridge } from "../bridge";

const counts = new Map<string, number>();
const subscribers = new Set<() => void>();
const changed = () => { for (const fn of subscribers) fn(); };

/** Mark (or unmark) a key pending; marks count, so two actions on one node both clear. */
export function setPending(key: string, on: boolean): void {
  const n = (counts.get(key) ?? 0) + (on ? 1 : -1);
  if (n > 0) counts.set(key, n); else counts.delete(key);
  changed();
}

export function isPending(key: string | null | undefined): boolean {
  return !!key && counts.has(key);
}

/** Whether anything is in flight for this key (a node card reads its own). */
export function usePendingKey(key: string | null | undefined): boolean {
  return useSyncExternalStore(
    (cb) => { subscribers.add(cb); return () => { subscribers.delete(cb); }; },
    () => isPending(key),
    () => false,
  );
}

/** Mirror a control's in-flight flag onto its node, for as long as it is on. */
export function useNodePending(key: string | null | undefined, on: boolean): void {
  useEffect(() => {
    if (!on || !key) return;
    setPending(key, true);
    return () => setPending(key, false);
  }, [key, on]);
}

/** Run `fn` when the page reconnects (a reply sent to the old socket never arrives). */
export function useOnReconnect(fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => bridge.onReconnect(() => ref.current()), []);
}

/** The attributes the shared look reads: spread them on any button or chip. */
export function pendingAttrs(on: boolean): { "data-pending"?: "true"; "aria-busy"?: true } {
  return on ? { "data-pending": "true", "aria-busy": true } : {};
}

/** The attribute a node card carries while something about it is in flight. */
export function nodePendingAttrs(on: boolean): { "data-node-pending"?: "true"; "aria-busy"?: true } {
  return on ? { "data-node-pending": "true", "aria-busy": true } : {};
}

/** Wait for the browser to paint what was just set (two frames, then a task). */
export function afterPaint(fn: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fn, 0)));
}

/** For a click whose work is synchronous (a re-layout): show pending, let it
 *  paint, run the work, clear once the result has painted. A second click
 *  while one is in flight is ignored. */
export function useAfterPaint(nodeKey?: string | null): [boolean, (work: () => void) => void] {
  const [on, setOn] = useState(false);
  const busy = useRef(false);
  useNodePending(nodeKey, on);
  const run = useCallback((work: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setOn(true);
    afterPaint(() => {
      try { work(); } finally {
        afterPaint(() => { busy.current = false; setOn(false); });
      }
    });
  }, []);
  return [on, run];
}
