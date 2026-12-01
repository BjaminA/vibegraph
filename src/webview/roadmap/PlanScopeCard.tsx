// The plan scope, agreed before the roadmap (2026-10-27, PLAN-M-PLANFLOW C1;
// Ben: "scope should be agreed before the roadmap"). Shown where the roadmap
// would be: draft it (one model call), then agree or drop each line, or add
// your own (agreed as written). "Draft roadmap" appears once it is agreed.

import React, { useEffect, useState } from "react";
import { Check, ListChecks, ListTodo, Loader2, Plus, X } from "lucide-react";
import { GateButton } from "../controls/GateButton";
import { usePlanScope, draftPlanScope, scopeOp } from "./scopeStore";
import { SCOPE_KINDS, SCOPE_KIND_WORDS, type ScopeKind, type ScopeLine } from "../../shared/plan_scope_types";

const TONE: Record<ScopeKind, string> = { in: "var(--accent-thread)", out: "var(--text-muted)", "done-when": "var(--accent-chat)", assumes: "var(--accent-warning)" };
const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.45 };
const iconBtn: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 6, border: "1px solid var(--border-edge)", background: "transparent", color: "var(--text-secondary)", fontSize: "var(--fs-11)", cursor: "pointer", fontFamily: "inherit" };

function Pill({ kind }: { kind: ScopeKind }) {
  return (
    <span data-scope-kind={kind} style={{ flex: "none", fontSize: "var(--fs-11)", padding: "0 8px", borderRadius: 999, border: `1px solid color-mix(in oklab, ${TONE[kind]} 55%, transparent)`, color: TONE[kind], whiteSpace: "nowrap" }}>
      {SCOPE_KIND_WORDS[kind]}
    </span>
  );
}

function Line({ l }: { l: ScopeLine }) {
  const proposed = l.status === "proposed";
  const why = [l.cites.length ? `cites ${l.cites.join(", ")}` : l.by === "person" ? `stated by ${l.who ?? "a person"}` : "INFERRED: cites nothing it was shown",
    ...(l.plan?.length ? [`about ${l.plan.join(", ")}`] : []), ...(l.staleWhy ?? [])].join("\n");
  return (
    <div data-scope-line={l.id} data-scope-status={l.status} style={{ display: "flex", flexDirection: "column", gap: 4, padding: "4px 0", borderTop: "1px solid color-mix(in oklab, var(--border-edge) 60%, transparent)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }} title={why}>
        <Pill kind={l.kind} />
        <span style={{ fontSize: "var(--fsm-12)", color: "var(--text-primary)", flex: 1, minWidth: 0, lineHeight: 1.45 }}>{l.text}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 4 }}>
        <span style={{ ...small, flex: 1 }}>
          {proposed ? (l.cites.length ? `proposed · ${l.cites.length} cited` : "proposed · INFERRED") : `agreed${l.who ? ` by ${l.who}` : ""}`}
          {l.stale?.length ? " · STALE: what it cites changed" : ""}
        </span>
        {proposed && <button data-scope-agree={l.id} style={iconBtn} onClick={() => scopeOp({ op: "agree", id: l.id })}><Check size={14} strokeWidth={1.5} /> Agree</button>}
        <button data-scope-drop={l.id} style={iconBtn} onClick={() => scopeOp({ op: "drop", id: l.id })}><X size={14} strokeWidth={1.5} /> Drop</button>
      </div>
    </div>
  );
}

export function PlanScopeCard({ roadmapDrafting, onDraftRoadmap }: { roadmapDrafting: boolean; onDraftRoadmap: () => void }) {
  const s = usePlanScope();
  const [kind, setKind] = useState<ScopeKind>("in");
  const [text, setText] = useState("");
  const [open, setOpen] = useState(s.state !== "agreed");
  useEffect(() => { if (s.state !== "agreed") setOpen(true); }, [s.state]);
  const agreed = s.state === "agreed";
  const err = s.result && !s.result.ok ? s.result.error : null;
  return (
    <div data-plan-scope data-plan-scope-state={s.state} style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <ListChecks size={16} strokeWidth={1.5} color="var(--proposed-accent)" />
        <span style={{ fontSize: "var(--fs-12)", fontWeight: 700, color: "var(--text-primary)", flex: 1 }}>
          Plan scope{agreed ? ` agreed · ${s.agreed} line${s.agreed === 1 ? "" : "s"}` : s.proposed ? ` · ${s.proposed} to agree` : ""}
        </span>
        {agreed && <button data-plan-scope-toggle style={iconBtn} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"}</button>}
      </div>
      {!agreed && <span data-plan-scope-blocks style={small}>{s.blocks ?? "agree the plan scope, then draft the roadmap"}. The roadmap is drafted only from an agreed scope.</span>}
      {open && s.lines.length > 0 && (
        <div data-plan-scope-lines style={{ display: "flex", flexDirection: "column", maxHeight: 280, overflowY: "auto" }}>
          {SCOPE_KINDS.flatMap((k) => s.lines.filter((l) => l.kind === k)).map((l) => <Line key={l.id} l={l} />)}
        </div>
      )}
      {open && (
        <form data-plan-scope-add style={{ display: "flex", gap: 4 }} onSubmit={(e) => { e.preventDefault(); if (text.trim()) { scopeOp({ op: "add", kind, text: text.trim() }); setText(""); } }}>
          <select aria-label="kind of line" value={kind} onChange={(e) => setKind(e.target.value as ScopeKind)} style={{ ...iconBtn, padding: "2px 4px" }}>
            {SCOPE_KINDS.map((k) => <option key={k} value={k}>{SCOPE_KIND_WORDS[k]}</option>)}
          </select>
          <input aria-label="your own line" value={text} onChange={(e) => setText(e.target.value)} placeholder="add your own line" maxLength={200}
            style={{ flex: 1, minWidth: 0, fontSize: "var(--fs-11)", padding: "2px 8px", borderRadius: 6, border: "1px solid var(--border-edge)", background: "var(--bg-canvas)", color: "var(--text-primary)" }} />
          <button type="submit" style={iconBtn} aria-label="add the line"><Plus size={14} strokeWidth={1.5} /></button>
        </form>
      )}
      {err && <span data-plan-scope-error style={{ ...small, color: "var(--accent-error)" }}>{err}</span>}
      {s.result?.ok && s.result.detail && <span style={small}>{s.result.detail}</span>}
      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        {s.proposed > 1 && <button data-scope-agree-all style={iconBtn} onClick={() => scopeOp({ op: "agree", id: "all" })}><Check size={14} strokeWidth={1.5} /> Agree all ({s.proposed})</button>}
        <GateButton data-plan-scope-draft accent="chat" filled={!agreed && !s.lines.length} pending={!!s.drafting} pendingLabel={<><Loader2 size={14} strokeWidth={1.5} className="vg-spin" /> Drafting…</>}
          disabled={s.claude === false} title={s.claude === false ? "the claude CLI is unavailable" : "one model call, from what VibeGraph holds: the plan, ratified specs, stated rules, the map, the docs"}
          onClick={() => draftPlanScope()}>
          <ListChecks size={14} strokeWidth={1.5} /> {s.lines.length ? "Draft again" : "Draft plan scope"}
        </GateButton>
        {agreed && (
          <GateButton data-roadmap-draft accent="chat" filled pending={roadmapDrafting} pendingLabel="Drafting…" onClick={() => onDraftRoadmap()}>
            <ListTodo size={14} strokeWidth={1.5} /> Draft roadmap
          </GateButton>
        )}
      </div>
    </div>
  );
}
