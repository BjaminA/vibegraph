// The architecture map's filter bar (2026-12-17; the state is useMapFilters.ts,
// the classes edgeClass.ts). Bottom centre of the canvas, clear of the lens
// bar, the legend column and the zoom controls: which lines to show, where
// labels go, and whether hovering a card lights its lines.
//
// Three sections, each kept whole: on a narrow canvas the bar wraps between
// sections, never between a section's name and its buttons. The pills say a
// short name; the tooltip says the whole one.

import React from "react";
import { Filter, Crosshair, RotateCcw } from "lucide-react";
import { EDGE_CLASSES, EDGE_CLASS_LABEL, EDGE_CLASS_SHORT, hidesAny, type EdgeClass } from "./edgeClass";
import { DEFAULT_FILTERS, type LabelMode, type MapFilters } from "./useMapFilters";

const TONE: Record<EdgeClass | "unsure", string> = {
  hop: "var(--accent-thread)", write: "var(--accent-io-write)", read: "var(--accent-io)", call: "var(--text-secondary)", unsure: "var(--text-muted)",
};
const LABELS: { mode: LabelMode; text: string; title: string }[] = [
  { mode: "all", text: "All", title: "Every line's label" },
  { mode: "focus", text: "Focused", title: "Only the labels of the hovered or selected card's lines" },
  { mode: "none", text: "Off", title: "No labels (each line's text stays in its tooltip and the inspector)" },
];

const bar: React.CSSProperties = {
  position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)", zIndex: 30,
  display: "flex", alignItems: "center", columnGap: 12, rowGap: 4, padding: 4, flexWrap: "wrap", justifyContent: "center", maxWidth: "calc(100% - 160px)",
  background: "color-mix(in oklab, var(--bg-node) 92%, transparent)", border: "1px solid var(--border-edge)", borderRadius: 8,
  backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)", color: "var(--text-secondary)",
};
/** One section: never broken across rows. */
const section: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, flexWrap: "nowrap", whiteSpace: "nowrap" };
const heading: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, padding: "0 4px", color: "var(--text-muted)" };
const pill = (on: boolean, tone: string): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 4, cursor: "pointer", whiteSpace: "nowrap",
  border: `1px solid ${on ? `color-mix(in oklab, ${tone} 55%, transparent)` : "var(--border-edge)"}`,
  background: on ? `color-mix(in oklab, ${tone} 14%, transparent)` : "transparent",
  color: on ? "var(--text-primary)" : "var(--text-muted)", fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)",
  textDecoration: on ? "none" : "line-through",
});

export function MapFilterBar({ filters, onFilters, counts }: {
  filters: MapFilters; onFilters: (f: MapFilters) => void; counts?: Record<EdgeClass | "unsure", number>;
}) {
  const hidden = new Set(filters.hide.classes);
  const toggleClass = (c: EdgeClass) => {
    const next = new Set(hidden);
    if (next.has(c)) next.delete(c); else next.add(c);
    onFilters({ ...filters, hide: { ...filters.hide, classes: EDGE_CLASSES.filter((x) => next.has(x)) } });
  };
  const present = EDGE_CLASSES.filter((c) => (counts?.[c] ?? 0) > 0 || hidden.has(c));
  const changed = hidesAny(filters.hide) || filters.labels !== DEFAULT_FILTERS.labels || filters.focus !== DEFAULT_FILTERS.focus;
  const count = (k: EdgeClass | "unsure") => (counts ? ` ${counts[k]}` : "");
  // The accessible name starts with the words on the pill (WCAG 2.5.3), then the whole name.
  const name = (k: EdgeClass | "unsure") => `${EDGE_CLASS_SHORT[k]}${count(k)}${EDGE_CLASS_SHORT[k] === EDGE_CLASS_LABEL[k] ? "" : ` (${EDGE_CLASS_LABEL[k]})`}`;
  return (
    <div data-arch-filter-bar style={bar}>
      <span data-arch-filter-section="lines" style={section}>
        <span style={heading}><Filter size={16} strokeWidth={1.5} />Lines</span>
        {present.map((c) => (
          <button key={c} data-arch-filter-class={c} aria-pressed={!hidden.has(c)} onClick={() => toggleClass(c)} style={pill(!hidden.has(c), TONE[c])}
            aria-label={name(c)}
            title={`${hidden.has(c) ? "Show" : "Hide"} ${EDGE_CLASS_LABEL[c]}: cards stay where they are, the other lines re-route`}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: TONE[c] }} />
            {EDGE_CLASS_SHORT[c]}{count(c)}
          </button>
        ))}
        {(counts?.unsure ?? 0) > 0 || filters.hide.unsure ? (
          <button data-arch-filter-class="unsure" aria-pressed={!filters.hide.unsure} style={pill(!filters.hide.unsure, TONE.unsure)}
            aria-label={name("unsure")}
            onClick={() => onFilters({ ...filters, hide: { ...filters.hide, unsure: !filters.hide.unsure } })}
            title="Uncertain lines: ambiguous, only imported (not seen called) or of unknown protocol. Drawn faint, and hidden here whatever their kind">
            <span style={{ width: 8, height: 0, borderTop: `1px dashed ${TONE.unsure}` }} />
            {EDGE_CLASS_SHORT.unsure}{count("unsure")}
          </button>
        ) : null}
      </span>
      <span data-arch-filter-section="labels" style={section}>
        <span style={heading}>Labels</span>
        <span role="group" aria-label="Edge labels" style={{ display: "flex", gap: 0, border: "1px solid var(--border-edge)", borderRadius: 4, overflow: "hidden" }}>
          {LABELS.map((l) => (
            <button key={l.mode} data-arch-filter-labels={l.mode} aria-pressed={filters.labels === l.mode} title={l.title}
              onClick={() => onFilters({ ...filters, labels: l.mode })}
              style={{
                border: "none", padding: "4px 8px", cursor: "pointer", fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)",
                background: filters.labels === l.mode ? "color-mix(in oklab, var(--accent-thread) 18%, transparent)" : "transparent",
                color: filters.labels === l.mode ? "var(--text-primary)" : "var(--text-secondary)",
              }}>{l.text}</button>
          ))}
        </span>
      </span>
      <span data-arch-filter-section="focus" style={section}>
        <button data-arch-filter-focus aria-pressed={filters.focus} onClick={() => onFilters({ ...filters, focus: !filters.focus })}
          title="Focus on hover: hovering or selecting a card lights its lines and the cards they reach, and fades the rest"
          style={{ ...pill(filters.focus, "var(--accent-thread)"), textDecoration: "none" }}>
          <Crosshair size={16} strokeWidth={1.5} />Focus
        </button>
        {changed && (
          <button data-arch-filter-reset onClick={() => onFilters(DEFAULT_FILTERS)} title="Reset: show every line, every label, focus on hover"
            aria-label="Reset the filters"
            style={{ display: "flex", alignItems: "center", border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4 }}>
            <RotateCcw size={16} strokeWidth={1.5} />
          </button>
        )}
      </span>
    </div>
  );
}
