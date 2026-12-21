// The System view's two mode buttons, top-left of the canvas (moved out of
// SystemView.tsx 2026-12-17, unchanged): Subsystems, and the Architecture map.

import React from "react";
import { Boxes, Map as MapIcon } from "lucide-react";

const button = (active: boolean, left: number): React.CSSProperties => ({
  position: "absolute",
  // Below the toolbar however far it wraps (overlap pass).
  top: "max(84px, calc(var(--vg-toolbar-bottom, 43px) + 8px))",
  left,
  zIndex: 30,
  display: "flex",
  alignItems: "center",
  gap: 6,
  // shown as the Architecture button shows itself when it is the one open
  background: active
    ? "color-mix(in oklab, var(--accent-thread) 18%, var(--bg-node))"
    : "color-mix(in oklab, var(--bg-node) 90%, transparent)",
  border: `1px solid ${active ? "var(--accent-thread)" : "var(--border-edge)"}`,
  borderRadius: 8,
  padding: "5px 10px",
  color: active ? "var(--text-primary)" : "var(--text-secondary)",
  fontFamily: "var(--font-ui)",
  fontSize: "var(--fs-11)",
  cursor: "pointer",
  backdropFilter: "blur(6px)",
  WebkitBackdropFilter: "blur(6px)",
});

export function SystemModeButtons({ mode, onSubsystems, onToggleMap }: { mode: "subsystems" | "map"; onSubsystems: () => void; onToggleMap: () => void }) {
  return (
    <>
      {/* Mode toggle — top-left of the canvas (mirrors the thread-view
          orientation toggle), clear of the breadcrumb. */}
      <button data-system-mode-toggle data-mode={mode} data-active={mode === "subsystems" ? "true" : "false"} onClick={onSubsystems}
        title="Subsystems — the system tier's cards: frontend, backend, stores, external services" style={button(mode === "subsystems", 12)}>
        <Boxes size={14} strokeWidth={1.5} />
        Subsystems
      </button>
      {/* M-ARCH.2 — the architecture map: clusters, boundary tools and the
          protocol on every edge, all derived from the IR. */}
      <button data-system-arch-toggle data-active={mode === "map" ? "true" : "false"} onClick={onToggleMap}
        title={mode === "map" ? "Leave the architecture map" : "Architecture map — clusters, tools and the protocol on every edge, derived from the code"}
        style={button(mode === "map", 132)}>
        <MapIcon size={14} strokeWidth={1.5} />
        Architecture
      </button>
    </>
  );
}
