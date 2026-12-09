// The EXPLAIN panel (2026-12-08, PLAN-M-EXPLAIN E8): "how is this set up?",
// one page for a person who has not seen the code: the nine sections the CLI
// (`vibegraph explain`) and the export (explain.md) write, from the same
// builder on the server (src/server/explain_server.ts), so the three cannot
// disagree. Every line carries its kind as a pill (DERIVED, STATED, PLANNED,
// OBSERVED, PROPOSED) and where it comes from; a line whose source moved on
// says STALE / GONE / OLD. Read on demand, again after each re-derive. The
// panel writes nothing.

import React, { useEffect, useSyncExternalStore } from "react";
import { Map as MapIcon } from "lucide-react";
import { SheetPortal, SheetBody, type SheetSlot } from "./panels/PanelSheet";
import { Verdict } from "./panels/Chip";
import { bridge, type ExtensionMessage } from "./types";
import type { ExplainLine, ExplainPage } from "../server/explain_page";
import { defineTerm, say } from "../shared/describe_vocab";

interface ExplainState { page: ExplainPage | null; error: string | null; subsystem: string | null; asked: boolean }
let state: ExplainState = { page: null, error: null, subsystem: null, asked: false };
let listening = false;
let queued: ReturnType<typeof setTimeout> | null = null;
const subscribers = new Set<() => void>();
const set = (s: Partial<ExplainState>) => { state = { ...state, ...s }; for (const f of subscribers) f(); };
const ask = () => { set({ asked: true }); bridge.postMessage({ type: "explain-get", payload: { subsystem: state.subsystem } } as never); };

function listen(): void {
  if (listening) return;
  listening = true;
  bridge.onMessage((m: ExtensionMessage) => {
    const t = (m as { type: string }).type;
    if (t === "explain-page") {
      const p = (m as unknown as { payload?: { page?: ExplainPage | null; error?: string } }).payload;
      set({ page: p?.page ?? null, error: p?.error ?? null });
    } else if ((t === "project-update" || t === "project-patch") && state.asked && !queued) {
      queued = setTimeout(() => { queued = null; ask(); }, 800);
    }
  });
  bridge.onReconnect(() => { if (state.asked) ask(); });
}
const subscribe = (cb: () => void) => { listen(); subscribers.add(cb); return () => { subscribers.delete(cb); }; };
const useExplain = () => useSyncExternalStore(subscribe, () => state);

const KINDS = ["derived", "stated", "planned", "observed", "proposed"] as const;
const KIND_V: Record<ExplainLine["kind"], string> = { DERIVED: "derived", STATED: "stated", PLANNED: "planned", OBSERVED: "observed", PROPOSED: "proposed" };
const small: React.CSSProperties = { fontSize: "var(--fs-12)", color: "var(--text-muted)", lineHeight: 1.5 };

function Line({ l }: { l: ExplainLine }) {
  return (
    <li data-explain-line data-kind={l.kind} data-terms={(l.terms ?? []).join(" ")} title={(l.terms ?? []).map((t) => `${t}: ${defineTerm(t) ?? ""}`).join(" · ")} data-stale={l.stale ? "true" : undefined} style={{ display: "flex", flexDirection: "column", gap: 4, padding: "8px 0", borderTop: "1px solid var(--border-edge)" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <Verdict v={KIND_V[l.kind]} label={l.kind} />
        {l.stale && <Verdict v="stale" label={l.stale.split(":")[0]} />}
        <span style={{ fontSize: "var(--fs-13)", color: "var(--text-primary)", lineHeight: 1.5, overflowWrap: "anywhere" }}>{l.text}</span>
      </div>
      {(l.cite || l.stale) && (
        <div style={{ ...small, fontFamily: l.cite && !l.cite.startsWith('"') ? "var(--font-mono)" : undefined, overflowWrap: "anywhere" }}>
          {l.cite}{l.stale ? `${l.cite ? " · " : ""}${l.stale}` : ""}
        </div>
      )}
    </li>
  );
}

export function ExplainPanel({ open, slot, onOpenMap }: { open: boolean; slot: SheetSlot | null; onOpenMap?: () => void }) {
  const s = useExplain();
  useEffect(() => { if (open) ask(); }, [open]);
  if (!open || !slot) return null;
  const p = s.page;
  const counts = p ? Object.entries(p.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ") : "";
  const nav = (p?.sections ?? []).map((sec) => ({ id: sec.id, label: `${sec.n}. ${sec.title}`, count: sec.lines.length + (sec.blocks ?? []).reduce((k, b) => k + b.lines.length, 0) }));
  return (
    <SheetPortal slot={slot} subtitle={p ? `${p.title}${p.subsystem ? ` · ${p.subsystem}` : ""}: ${counts}` : "how this project is set up"}>
      <SheetBody nav={nav}>
        <div data-explain style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={small}>
            {`Written from the code and the project's stated files, with no model, in the words of the describing vocabulary${p ? ` (version ${p.vocabulary})` : ""}. Every line says its kind: ${KINDS.map((k) => `${say("kind", k)} ${defineTerm(`kind:${k}`)}`).join(", ")}. `}The same page is <code>vibegraph explain</code> and <code>explain.md</code> in the export.
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label style={small} htmlFor="vg-explain-sub">Subsystem</label>
            <select id="vg-explain-sub" data-explain-subsystem value={s.subsystem ?? ""}
              onChange={(e) => { set({ subsystem: e.target.value || null }); ask(); }}
              style={{ background: "var(--bg-node)", border: "1px solid var(--border-edge)", borderRadius: 4, color: "var(--text-primary)", fontSize: "var(--fs-12)", padding: "4px 8px" }}>
              <option value="">the whole project</option>
              {(p?.subsystems ?? []).map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
            {onOpenMap && <button type="button" className="vg-btn" data-explain-open-map onClick={onOpenMap}><MapIcon size={16} strokeWidth={1.5} />Open the map</button>}
          </div>
          {s.error && <div data-explain-error style={{ ...small, color: "var(--accent-error)" }}>{s.error}</div>}
          {!p && !s.error && <div style={small}>Reading…</div>}
          {p?.sections.map((sec) => (
            <section key={sec.id} data-sheet-section={sec.id} data-explain-section={sec.id}>
              <h3 style={{ fontSize: "var(--fs-14)", fontWeight: 600, margin: "0 0 4px", color: "var(--text-primary)" }}>{`${sec.n}. ${sec.title}`}</h3>
              <div style={small}>{`From: ${sec.from}.`}</div>
              {(sec.blocks ?? []).map((b) => (
                <div key={b.title} style={{ marginTop: 8 }}>
                  <div style={{ fontSize: "var(--fs-12)", fontWeight: 600, color: "var(--text-secondary)" }}>{b.title}</div>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{b.lines.map((l, i) => <Line key={i} l={l} />)}</ul>
                </div>
              ))}
              {sec.lines.length > 0 && <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>{sec.lines.map((l, i) => <Line key={i} l={l} />)}</ul>}
              {!sec.lines.length && !(sec.blocks ?? []).some((b) => b.lines.length) && <div data-explain-empty style={{ ...small, marginTop: 8, fontStyle: "italic" }}>{sec.empty}</div>}
            </section>
          ))}
        </div>
      </SheetBody>
    </SheetPortal>
  );
}
