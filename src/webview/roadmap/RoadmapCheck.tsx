// The roadmap check in the panel (2026-10-26, src/server/roadmap_check.ts):
// each stage's flags under its row, and the summary above Approve. Asked for
// whenever the roadmap shown changes, and again when what it is checked
// against moves (a rule, the plan, a spec). Zero tokens; nothing blocks.

import React, { useEffect, useState } from "react";
import { TriangleAlert, Info } from "lucide-react";
import { bridge, type BuildPlan, type ExtensionMessage } from "../types";

export interface RoadmapFlagView { stage: string | null; check: string; level: "warn" | "note"; text: string }
export interface RoadmapCheckView { flags: RoadmapFlagView[]; summary: string[]; limits: string; error?: string }

/** A short stable key for one roadmap's checked content. */
function keyOf(r: BuildPlan): string {
  const s = JSON.stringify([r.description, r.items.map((i) => [i.id, i.capability, i.needs, i.groundedIn, i.builds ?? []])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

export function useRoadmapCheck(roadmap: BuildPlan | null): RoadmapCheckView | null {
  const key = roadmap ? keyOf(roadmap) : null;
  const [res, setRes] = useState<{ key: string; view: RoadmapCheckView } | null>(null);
  useEffect(() => {
    if (!roadmap || !key) return;
    const ask = () => bridge.postMessage({ type: "roadmap-check", payload: { key, roadmap: { description: roadmap.description, items: roadmap.items } } } as never);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onMsg = (m: ExtensionMessage) => {
      const msg = m as unknown as { type: string; payload?: RoadmapCheckView & { key?: string } };
      if (msg.type === "roadmap-check-result" && msg.payload?.key === key) setRes({ key, view: msg.payload });
      // what it is checked against moved: ask again, once
      else if (msg.type === "project-patch" || msg.type === "project-update") { if (timer) clearTimeout(timer); timer = setTimeout(ask, 300); }
    };
    bridge.onMessage(onMsg);
    ask();
    return () => { bridge.removeListener(onMsg); if (timer) clearTimeout(timer); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return res && res.key === key ? res.view : null;
}

const line = (level: "warn" | "note"): React.CSSProperties => ({
  display: "flex", gap: 4, alignItems: "flex-start", fontSize: "var(--fs-11)", lineHeight: 1.45,
  color: level === "warn" ? "var(--accent-warning)" : "var(--text-muted)",
});
const icon = (level: "warn" | "note") => (level === "warn"
  ? <TriangleAlert size={12} strokeWidth={1.5} style={{ flexShrink: 0, marginTop: 2 }} />
  : <Info size={12} strokeWidth={1.5} style={{ flexShrink: 0, marginTop: 2 }} />);

/** One stage's flags: warnings first, at most `max`, the rest counted. */
export function StageFlags({ flags, max = 2, onMore }: { flags: RoadmapFlagView[]; max?: number; onMore: () => void }) {
  if (!flags.length) return null;
  const sorted = [...flags].sort((a, b) => (a.level === b.level ? 0 : a.level === "warn" ? -1 : 1));
  return (
    <div data-roadmap-flags={flags.length} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "0 4px 4px 28px" }}>
      {sorted.slice(0, max).map((f, i) => <span key={i} data-roadmap-flag={f.check} data-flag-level={f.level} style={line(f.level)}>{icon(f.level)}{f.text}</span>)}
      {sorted.length > max && (
        <button type="button" className="vg-sheet-btn" onClick={onMore} style={{ alignSelf: "flex-start" }}>{sorted.length - max} more to look at</button>
      )}
    </div>
  );
}

/** Above Approve: the count, what is about the whole roadmap, and what the check cannot see. */
export function CheckSummary({ view }: { view: RoadmapCheckView }) {
  if (view.error) return <div data-roadmap-check-error style={line("note")}>{icon("note")}the roadmap could not be checked: {view.error}</div>;
  const whole = view.flags.filter((f) => !f.stage);
  return (
    <div data-roadmap-check-summary style={{ display: "flex", flexDirection: "column", gap: 4, border: "1px solid var(--border-edge)", borderRadius: 8, padding: 8 }}>
      <span style={{ fontSize: "var(--fs-12)", color: "var(--text-primary)", fontWeight: 600 }}>Before you approve: {view.summary[0]}</span>
      {view.summary.length > 1 && <span style={line("note")}>{view.summary.slice(1).join(" · ")}</span>}
      {whole.map((f, i) => <span key={i} data-roadmap-flag={f.check} data-flag-level={f.level} style={line(f.level)}>{icon(f.level)}{f.text}</span>)}
      <span style={{ ...line("note"), fontStyle: "italic" }}>{view.limits}</span>
    </div>
  );
}
