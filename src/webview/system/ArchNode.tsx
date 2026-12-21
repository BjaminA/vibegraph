// M-ARCH.2 — one box on the architecture map: a CLUSTER of entry points or a
// TOOL a cluster calls. Tokens only, lucide only; the hover lift is the
// depth cue (SubsystemNode's precedent). A stated role and a non-derived
// source are chips on the card, so provenance is read where the box is.

import React, { useRef, useState } from "react";
import { Handle, Position } from "@xyflow/react";
import { Split, Monitor, Router } from "lucide-react";
import type { ArchNodeRecord, PlanFlowRecord } from "../../shared/protocol";
import { archVisual } from "./arch_visual";
import { planChipTexts, badgeTexts, weightStep, labelLines, LABEL_LINE } from "./archLayout";
import { opIcon } from "./opIcons";
import { verdictTone } from "../planTone";
import { nodePendingAttrs, pendingAttrs, useAfterPaint, usePendingKey } from "../controls/pending";

const labelText = (kind: ArchNodeRecord["kind"]): React.CSSProperties => ({
  fontFamily: kind === "tool" ? "var(--font-mono)" : "var(--font-ui)",
  fontSize: "var(--fs-13)", fontWeight: 600, color: "var(--text-primary)",
});
const SUB_TEXT: React.CSSProperties = { fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)", color: "var(--text-muted)" };

export function ArchNode({ data, selected }: { data: { node: ArchNodeRecord; dim?: boolean; lit?: boolean; onTogglePlanFlows?: (id: string) => void;
  /** 2026-10-27 (useArchBuilding.ts): who is building this box now; it arrived with the last re-derive */
  building?: string; arrived?: boolean;
  /** 2026-12-04 (plan feedback 5, MapFlows' lightFlow): the steps the lit planned thread places here */
  flowSteps?: string[];
  /** 2026-12-17 (archLayout portHeights): the height the layout gave a card with many ports, border and padding included */
  minH?: number }; selected?: boolean }) {
  const n = data.node;
  const visual = archVisual(n.category);
  // A dispatcher is the scripts family's accent with its own glyph: the one
  // script the others are run THROUGH.
  const { accent, quiet } = visual;
  // M-BROKER: a command broker, the service the hops pass through
  const Icon = n.kind === "hub" ? Split : n.kind === "actor" ? Monitor : n.kind === "broker" ? Router : visual.icon;
  const [hover, setHover] = useState(false);
  // 2026-11-03 — pending (controls/pending.ts): the card breathes while work
  // about it is in flight (the inspector's Scope, the plan chip's re-layout)
  const nodePending = usePendingKey(`arch:${n.id}`);
  const [planPending, runPlan] = useAfterPaint(`arch:${n.id}`);
  // 2026-10-28: a name or sublabel the card cuts shows whole on hover, over
  // the card: the height the router routes around (cardHeight) never changes
  const labelRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const [cut, setCut] = useState(false);
  const isCut = (el: HTMLElement | null) => !!el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
  const lines = labelLines(n);
  const a = `var(${accent})`;
  const chips: { text: string; title: string; tone: string }[] = [];
  if (n.roleStatedBy) chips.push({ text: `role · ${n.roleStatedBy}`, title: `the role was stated by constraint ${n.roleStatedBy}, not a table`, tone: "var(--accent-config)" });
  if (n.labelSource) chips.push({ text: `named · ${n.labelSource}`, title: `display name ${n.labelSource}; the code calls it ${n.derivedLabel}`, tone: n.labelSource === "proposed" ? "var(--proposed-border)" : "var(--accent-config)" });
  if (n.source !== "derived") chips.push({ text: n.source, title: `${n.source} — not derived from the code`, tone: "var(--proposed-border)" });
  if (n.dispatches?.length) {
    const total = n.dispatches.reduce((k, g) => k + g.scripts.length, 0);
    chips.push({ text: `${total} scripts`, title: `dispatches ${total} scripts in ${n.dispatches.length} directories — click the card for the list`, tone: "var(--accent-thread)" });
  }
  if (n.members?.length && n.category !== "config" && !n.id.startsWith("data:")) chips.push({ text: `${n.members.length} tools`, title: `one box for ${n.members.length} tools of this kind; the Tools lens draws each`, tone: "var(--text-muted)" });
  if (n.wrappedBy?.length) chips.push({ text: `via ${n.wrappedBy[0]}${n.wrappedBy.length > 1 ? ` +${n.wrappedBy.length - 1}` : ""}`, title: `wrapped by the project funnel(s) ${n.wrappedBy.join(", ")}`, tone: "var(--text-muted)" });
  const internal = n.internalHops ? Object.entries(n.internalHops).map(([k, v]) => `${v} ${k}`).join(", ") : "";
  // The plan's chips — texts from archLayout's planChipTexts, so the card's
  // measured height and the drawn chips never disagree.
  const planTexts = planChipTexts(n);
  const planChips: { kind: string; text: string; title: string; tone: string; onClick?: () => void }[] = [];
  let k = 0;
  if (n.plannedAs) planChips.push({ kind: "planned", text: planTexts[k++], tone: verdictTone(n.plannedAs.verdict), title: `the plan's ${n.plannedAs.label} (${n.plannedAs.id}) — ${n.plannedAs.verdict}: this box is where the code realises it` });
  if (n.planFlows?.length) planChips.push({ kind: "threads", text: planTexts[k++], tone: "var(--accent-thread)", title: `${n.planFlowsOpen ? "hide" : "show"} the planned threads: ${n.planFlows.map((f) => `${f.id} (${f.verdict})`).join(", ")}`, onClick: data.onTogglePlanFlows ? () => data.onTogglePlanFlows!(n.id) : undefined });
  if (n.planThrough?.length) planChips.push({ kind: "through", text: planTexts[k++], tone: "var(--accent-thread)", title: `planned threads that pass through here (they start elsewhere): ${n.planThrough.join(", ")}` });
  if (n.planPivotal) planChips.push({ kind: "pivotal", text: planTexts[k++], tone: "var(--accent-warning)", title: `pivotal: ${n.planPivotal} — a change here touches every thread that crosses it` });
  if (n.planRules?.length) planChips.push({ kind: "rules", text: planTexts[k++], tone: "var(--accent-config)", title: n.planRules.join("\n") });
  if (n.planQuestions?.length) planChips.push({ kind: "open", text: planTexts[k++], tone: "var(--accent-warning)", title: n.planQuestions.join("\n") });
  if (n.planStages?.length) planChips.push({ kind: "stages", text: planTexts[k++], tone: "var(--proposed-accent)", title: `roadmap stages that build what this box holds:\n${n.planStages.join("\n")}` });

  const badges = badgeTexts(n);
  return (
    <div
      data-arch-node
      data-arch-id={n.id}
      data-arch-kind={n.kind}
      data-arch-category={n.category}
      data-arch-source={n.source}
      data-arch-dim={data.dim ? "true" : undefined}
      data-arch-building={data.building ? "true" : undefined}
      data-arch-arrived={data.arrived ? "true" : undefined}
      {...nodePendingAttrs(nodePending)}
      className={[data.building ? "vg-arch-building" : "", data.arrived ? "vg-arch-arrived" : ""].filter(Boolean).join(" ") || undefined}
      aria-label={`${n.label}, ${n.sublabel}${data.building ? `, being built by ${data.building}` : ""}`}
      onMouseEnter={() => { setHover(true); setCut(isCut(labelRef.current) || isCut(subRef.current)); }}
      onMouseLeave={() => setHover(false)}
      style={{
        position: "relative",
        width: 240,
        // content-box: 24px of padding and a 2px border sit outside it
        ...(data.minH ? { minHeight: data.minH - 26 } : {}),
        background: "var(--bg-node)",
        // 2026-12-04 (plan feedback 4): a pivotal box has the warning tone's border (the legend says why)
        border: `1px solid ${n.planPivotal ? "var(--accent-warning)" : `color-mix(in oklab, ${a} ${hover || selected ? 75 : 45}%, transparent)`}`,
        borderStyle: n.source === "proposed" || n.source === "planned" ? "dashed" : "solid",
        borderRadius: n.kind === "tool" ? 8 : 14,
        padding: "12px 16px",
        // A planned box is a ghost: it is not in the code.
        opacity: data.dim ? 0.25 : n.source === "planned" ? 0.72 : quiet ? 0.85 : 1,
        outline: data.lit ? "2px solid var(--accent-thread)" : undefined,
        transform: hover ? "translateY(-2px)" : "none",
        transition: "transform var(--motion-hover-dur) var(--motion-hover-ease), border-color var(--motion-hover-dur) var(--motion-hover-ease)",
        boxShadow: [hover || selected ? "var(--shadow-control)" : "", n.planPivotal ? "0 0 0 1px var(--accent-warning)" : ""].filter(Boolean).join(", ") || "none",
      }}
    >
      <Handle type="target" position={Position.Left} style={{ opacity: 0, pointerEvents: "none" }} />
      <Handle type="source" position={Position.Right} style={{ opacity: 0, pointerEvents: "none" }} />
      {/* on the border, out of the flow: the card's measured height (archLayout) stays the same */}
      {data.building && (
        <span data-arch-building-pill title={`being built now: ${data.building}`} style={{
          position: "absolute", top: -8, right: 12, fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", lineHeight: "16px",
          color: "var(--accent-chat)", background: "var(--bg-node)", border: "1px solid color-mix(in oklab, var(--accent-chat) 55%, transparent)",
          borderRadius: 8, padding: "0 8px", whiteSpace: "nowrap",
        }}>building</span>
      )}
      {/* 2026-12-04 (plan feedback 5): the steps a lit planned thread places
          on this box, under the card and out of its flow (cardHeight unchanged) */}
      {data.flowSteps?.length ? (
        <div data-arch-flow-steps style={{ position: "absolute", top: "100%", left: 8, right: 8, marginTop: 4, zIndex: 5, display: "flex", flexDirection: "column", gap: 4, pointerEvents: "none" }}>
          {data.flowSteps.map((s, i) => (
            <span key={i} data-arch-flow-step={s} style={{
              fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", lineHeight: "16px", color: "var(--text-primary)",
              background: "var(--bg-node)", border: "1px dashed var(--accent-thread)", borderRadius: 4, padding: "0 4px", overflowWrap: "anywhere",
            }}>{s}</span>
          ))}
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          background: `color-mix(in oklab, ${a} 14%, transparent)`, color: a,
        }}>
          <Icon size={16} strokeWidth={1.5} />
        </div>
        <div style={{ minWidth: 0, flex: 1, position: "relative" }}>
          {/* 2026-12-04 (plan feedback 3): wraps to the lines cardHeight reserved (labelLines), up to three */}
          <div ref={labelRef} data-arch-label data-arch-label-lines={lines} style={{
            ...labelText(n.kind), lineHeight: `${LABEL_LINE}px`, overflow: "hidden", overflowWrap: "anywhere",
            display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lines,
          }} title={n.label}>{n.label}</div>
          <div ref={subRef} data-arch-sublabel style={{ ...SUB_TEXT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={n.sublabel}>{n.sublabel}</div>
          {hover && cut && (
            <div data-arch-label-full aria-hidden style={{
              position: "absolute", top: 0, left: -8, zIndex: 6, width: "max-content", maxWidth: 520, padding: "0 8px",
              borderRadius: 4, background: "var(--bg-node)", boxShadow: "var(--shadow-control)", pointerEvents: "none", overflowWrap: "anywhere",
            }}>
              <div style={labelText(n.kind)}>{n.label}</div>
              <div style={SUB_TEXT}>{n.sublabel}</div>
            </div>
          )}
        </div>
      </div>
      {(chips.length > 0 || internal || planChips.length > 0 || badges.length > 0 || (n.ioWords?.length ?? 0) > 0) && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 8 }}>
          {chips.map((c) => (
            <span key={c.text} data-arch-chip={c.text} title={c.title} style={{
              fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", color: c.tone,
              border: `1px solid color-mix(in oklab, ${c.tone} 45%, transparent)`, borderRadius: 4, padding: "0 4px",
              // One line, cut to the card: a long funnel path wrapped inside
              // its chip and grew the card past the height the router
              // routes around (the full text is the title).
              maxWidth: "100%", boxSizing: "border-box", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{c.text}</span>
          ))}
          {internal && (
            <span data-arch-internal title="hops whose both ends sit inside this cluster — counted, not drawn" style={{
              fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", color: "var(--text-muted)",
              maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{`internal: ${internal}`}</span>
          )}
          {planChips.map((c) => (
            <span
              key={c.text} data-arch-plan-chip={c.kind} title={c.title}
              role={c.onClick ? "button" : undefined} tabIndex={c.onClick ? 0 : undefined}
              aria-expanded={c.kind === "threads" ? !!n.planFlowsOpen : undefined}
              {...pendingAttrs(planPending && !!c.onClick)}
              onClick={c.onClick ? (e) => { e.stopPropagation(); runPlan(c.onClick!); } : undefined}
              onKeyDown={c.onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); runPlan(c.onClick!); } } : undefined}
              style={{
                fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", color: c.tone,
                border: `1px ${c.kind === "planned" ? "solid" : "dashed"} color-mix(in oklab, ${c.tone} 45%, transparent)`, borderRadius: 4, padding: "0 4px",
                cursor: c.onClick ? "pointer" : "default", whiteSpace: "nowrap",
              }}
            >{c.text}</span>
          ))}
          {(n.ioWords ?? []).map((w) => {
            const I = opIcon(w.icon);
            return (
              <span key={`w:${w.id}`} data-arch-io-word={w.id} className="vg-op" style={{ ["--a" as string]: `var(${w.accent})` } as React.CSSProperties}>
                <I size={16} strokeWidth={1.5} aria-hidden />{w.label}
              </span>
            );
          })}
          {badges.map((b) => (
            <span key={b.id} data-arch-badge={b.id} title={b.title} style={{
              fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", color: "var(--accent-config)",
              background: "color-mix(in oklab, var(--accent-config) 12%, transparent)", borderRadius: 8, padding: "0 4px", whiteSpace: "nowrap",
            }}>{b.text}</span>
          ))}
        </div>
      )}
      {n.planFlowsOpen && n.planFlows?.length ? <PlanFlows flows={n.planFlows} /> : null}
      {n.weight !== undefined ? <WeightBar node={n} tone={a} /> : null}
    </div>
  );
}

/** The Data lens's size: a bar as long as the box's weight, and the card a
 *  step taller per third of it. Heights match archLayout's weightHeight. */
function WeightBar({ node, tone }: { node: ArchNodeRecord; tone: string }) {
  const w = Math.max(0, Math.min(1, node.weight ?? 0));
  return (
    <div data-arch-weight={weightStep(node)} title="how many records, against the largest box on the map (a log scale)"
      style={{ marginTop: 8, height: 4 + weightStep(node) * 12, boxSizing: "border-box" }}>
      <div style={{ height: 4, width: `${Math.max(4, Math.round(w * 100))}%`, borderRadius: 2, background: `color-mix(in oklab, ${tone} 55%, transparent)` }} />
    </div>
  );
}

/** A box's planned threads, open: each a title line (id + verdict) and its
 *  primary steps as a dashed chain; a step plan-check did not find is struck
 *  through. Heights match archLayout's planFlowsHeight (8 + 38 a thread). */
function PlanFlows({ flows }: { flows: PlanFlowRecord[] }) {
  return (
    <div data-arch-plan-flows style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
      {flows.map((f) => {
        const tone = verdictTone(f.verdict);
        return (
          <div key={f.id} data-arch-plan-flow={f.id} data-verdict={f.verdict} title={`${f.id} — ${f.verdict}${f.steps.some((s) => s.missing) ? `; not found: ${f.steps.filter((s) => s.missing).map((s) => s.text).join(", ")}` : ""}`}
            style={{ height: 34, borderLeft: `2px dashed ${tone}`, paddingLeft: 8, boxSizing: "border-box" }}>
            <div style={{ display: "flex", gap: 8, fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)", lineHeight: "17px", whiteSpace: "nowrap", overflow: "hidden" }}>
              <span style={{ color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis" }}>{f.id}</span>
              <span style={{ color: tone, flexShrink: 0 }}>{f.verdict}</span>
            </div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)", lineHeight: "17px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "var(--text-muted)" }}>
              {f.steps.map((s, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <span style={{ color: tone }}>{" ⇢ "}</span>}
                  <span data-missing={s.missing ? "true" : undefined} style={{ textDecoration: s.missing ? "line-through" : undefined, color: s.missing ? "var(--accent-warning)" : undefined }}>{s.text}</span>
                </React.Fragment>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
