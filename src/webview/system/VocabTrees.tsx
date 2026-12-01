// A Data lens box's vocabularies, drawn as collapsible trees in the inspector
// (2026-10-30, a field review's §8 G). Each is fetched only when a person opens
// it (`data-vocab-get`, src/server/data_vocab_tree.ts): the terms stay on this
// page. The first level is open; a node with children opens on a press.

import React, { useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { bridge, type ExtensionMessage } from "../types";
import type { VocabNode, VocabTree } from "../../server/data_vocab_tree";

type Entry = { tree: VocabTree | null; loading: boolean };
const trees = new Map<string, Entry>();
const subscribers = new Set<() => void>();
let listening = false;
let version = 0;
const keyOf = (source: string, at: string) => `${source}\u0000${at}`;

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    if ((m as { type: string }).type !== "data-vocab") return;
    const p = (m as unknown as { payload?: { source?: string; at?: string; tree?: VocabTree | null } }).payload ?? {};
    trees.set(keyOf(p.source ?? "", p.at ?? ""), { tree: p.tree ?? null, loading: false });
    version++;
    for (const s of subscribers) s();
  });
}
const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); return () => { subscribers.delete(cb); }; };
function ask(source: string, at: string): void {
  const k = keyOf(source, at);
  if (trees.get(k)?.loading || trees.get(k)?.tree) return;
  trees.set(k, { tree: null, loading: true });
  bridge.postMessage({ type: "data-vocab-get", payload: { source, at } } as never);
}

const WORD: Record<string, string> = { tree: "a tree", parent: "a hierarchy", lookup: "a lookup", labels: "labelled codes" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", lineHeight: "16px", color: "var(--text-muted)" };
const toggle: React.CSSProperties = { border: "none", background: "transparent", padding: 0, cursor: "pointer", color: "var(--text-muted)", display: "inline-flex" };

function Node({ n, depth }: { n: VocabNode; depth: number }) {
  const [open, setOpen] = useState(depth === 0);
  const kids = n.children ?? [];
  return (
    <div data-vocab-node={n.id} style={{ paddingLeft: depth ? 12 : 0 }}>
      <div style={row}>
        {kids.length ? (
          <button type="button" style={toggle} aria-expanded={open} aria-label={`${open ? "close" : "open"} ${n.id}`} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />}
          </button>
        ) : <span style={{ width: 16, flexShrink: 0 }} />}
        <span style={{ color: "var(--text-primary)" }}>{n.id}</span>
        {n.label ? <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.label}</span> : null}
        {kids.length ? <span>· {kids.length}</span> : null}
      </div>
      {open && kids.map((k) => <Node key={k.id} n={k} depth={depth + 1} />)}
    </div>
  );
}

export function VocabTrees({ source, vocabularies }: { source: string; vocabularies: Array<{ at: string; kind: string; nodes: number }> }) {
  useSyncExternalStore(subscribe, () => version);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div data-vocab-trees style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
      {vocabularies.map((v) => {
        const k = keyOf(source, v.at), isOpen = !!open[k], entry = trees.get(k);
        return (
          <div key={k} data-vocab={v.at || "(the records)"}>
            <button type="button" data-vocab-toggle={v.at} aria-expanded={isOpen}
              onClick={() => { if (!isOpen) ask(source, v.at); setOpen({ ...open, [k]: !isOpen }); }}
              style={{ ...toggle, ...row, color: "var(--text-primary)", fontFamily: "var(--font-ui)", fontSize: "var(--fs-12)" }}>
              {isOpen ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />}
              {WORD[v.kind] ?? v.kind} of {v.nodes} at {v.at || "(the records)"}
            </button>
            {isOpen && (
              <div data-vocab-tree style={{ paddingLeft: 16, marginTop: 4 }}>
                {entry?.loading ? <div style={row}>reading…</div>
                  : entry?.tree ? <>
                    {entry.tree.nodes.map((n) => <Node key={n.id} n={n} depth={0} />)}
                    {entry.tree.shown < entry.tree.total ? <div style={row}>+{entry.tree.total - entry.tree.shown} more, not drawn</div> : null}
                  </> : <div style={row}>not found: the file may have changed since the map was read</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
