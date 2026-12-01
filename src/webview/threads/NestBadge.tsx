// M-NEST L2 — nest badge, top-right. Teal (Family-1, structural — a nest
// is navigation, not severity). Two honest states:
//   • EXTRACTED (hasNested): clickable, toggles the nest open/closed; the
//     glyph shows the current state. Solid border.
//   • UNCAPTURED (nestsInnerCalls && !nestExtracted): the statement hides
//     calls v1 detected but did not decompose (chains / comprehensions /
//     literals). Non-clickable, DASHED border — the path is incomplete
//     here, signalled, never silently complete.
// Moved out of ThreadNode.tsx 2026-11-03, when the toggle gained its pending
// state (controls/pending.ts): the badge paints pending first, then re-lays.

import React from "react";
import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { pendingAttrs, useAfterPaint } from "../controls/pending";

export function NestBadge({ id, hasNested, expanded, uncaptured }: {
  id: string;
  hasNested: boolean;
  expanded: boolean;
  uncaptured: boolean;
}) {
  const [pending, run] = useAfterPaint(`thread:${id}`);
  if (hasNested) return (
    <div
      className="vg-thread-nest-badge"
      data-nest-badge
      data-nest-expanded={expanded ? "true" : "false"}
      role="button"
      tabIndex={0}
      title={expanded ? "Collapse nested calls" : "Expand nested calls"}
      {...pendingAttrs(pending)}
      onClick={(e) => {
        e.stopPropagation();
        run(() => window.dispatchEvent(new CustomEvent("vg-toggle-nest", { detail: { nodeId: id } })));
      }}
      style={{
        position: "absolute",
        top: -10,
        right: 8,
        display: "flex",
        alignItems: "center",
        gap: 3,
        padding: "1px 6px",
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        fontFamily: "var(--font-ui)",
        color: "var(--accent-thread)",
        background: "color-mix(in oklab, var(--accent-thread) 18%, var(--bg-canvas))",
        border: "1px solid color-mix(in oklab, var(--accent-thread) 55%, transparent)",
        borderRadius: 4,
        lineHeight: 1.35,
        cursor: "pointer",
      }}
    >
      {expanded
        ? <ChevronsDownUp size={11} strokeWidth={1.8} />
        : <ChevronsUpDown size={11} strokeWidth={1.8} />}
      nests
    </div>
  );
  if (!uncaptured) return null;
  return (
    <div
      className="vg-thread-nest-badge"
      data-nest-badge
      data-nest-uncaptured="true"
      title="Hides nested calls not yet decomposed (chain / comprehension / literal) — the path is incomplete here"
      style={{
        position: "absolute",
        top: -10,
        right: 8,
        display: "flex",
        alignItems: "center",
        gap: 3,
        padding: "1px 6px",
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        fontFamily: "var(--font-ui)",
        color: "color-mix(in oklab, var(--accent-thread) 70%, var(--text-muted))",
        background: "color-mix(in oklab, var(--accent-thread) 10%, var(--bg-canvas))",
        border: "1px dashed color-mix(in oklab, var(--accent-thread) 45%, transparent)",
        borderRadius: 4,
        lineHeight: 1.35,
      }}
    >
      <ChevronsUpDown size={11} strokeWidth={1.8} />
      nests*
    </div>
  );
}
