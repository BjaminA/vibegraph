// The project's data and cache folders as the page knows them (2026-10-27,
// src/server/data_layout.ts): asked for on first use and again after each
// re-derive (the server reads the disk at most every ten seconds). Read by the
// Files panel's "Data and other folders" and the architecture map's file-store
// inspector.

import { useSyncExternalStore } from "react";
import { bridge, type ExtensionMessage } from "../types";
import type { DataDir, DataLayout } from "../../server/data_layout";

let layout: DataLayout | null = null;
let listening = false;
let queued: ReturnType<typeof setTimeout> | null = null;
const subscribers = new Set<() => void>();
const ask = () => bridge.postMessage({ type: "data-layout-get" } as never);
const askSoon = () => { if (queued) return; queued = setTimeout(() => { queued = null; ask(); }, 500); };

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    const t = (m as { type: string }).type;
    if (t === "data-layout") {
      layout = (m as unknown as { payload?: { layout?: DataLayout | null } }).payload?.layout ?? null;
      for (const s of subscribers) s();
    } else if (t === "project-update" || t === "project-patch") askSoon();
  });
  bridge.onReconnect(ask);
  ask();
}

const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); return () => { subscribers.delete(cb); }; };

export function useDataLayout(): DataLayout | null {
  return useSyncExternalStore(subscribe, () => layout);
}

/** Every data folder named `name`, anywhere in the tree (a file store names its folder, not its path). */
export function findDataDirs(l: DataLayout | null, name: string): DataDir[] {
  const out: DataDir[] = [];
  const walk = (d: DataDir) => { if (d.name === name) out.push(d); else d.dirs.forEach(walk); };
  (l?.roots ?? []).forEach(walk);
  return out;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** "1,204 files · 2.3 MB · json, csv" */
export function dirSummary(d: DataDir): string {
  return [`${d.files.toLocaleString("en-GB")} file${d.files === 1 ? "" : "s"}`, fmtBytes(d.bytes), d.exts.slice(0, 2).map((e) => e.ext).join(", ")].filter(Boolean).join(" · ") + (d.partly ? " · partly counted" : "");
}
