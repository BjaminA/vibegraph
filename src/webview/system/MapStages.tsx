// THE ROADMAP on the map (2026-10-27, PLAN-M-PLANFLOW C3's layer): the
// roadmap's stages in order, each with its status; choosing one lights the
// boxes and edges it builds (useArchBuilding.ts, through the map's own
// placement) and dims the rest, as a flow does. "View on map" from a roadmap
// row, a `stage:<id>` deep link and `show stage:<id>` open it with that stage
// chosen. A stage that names nothing, or items no box stands for, says so.

import React, { useState } from "react";
import { ListTodo, ChevronDown, ChevronRight } from "lucide-react";
import type { BuildPlan } from "../../shared/protocol";
import { StatusGlyph } from "../StatusGlyph";
import type { LitStage } from "./useArchBuilding";

export function MapStages({ roadmap, active, lit, onActive }: { roadmap: Pick<BuildPlan, "items"> | null; active: string | null; lit: LitStage | null; onActive: (id: string | null) => void }) {
  const [openRaw, setOpen] = useState(false);
  const items = roadmap?.items ?? [];
  if (!items.length) return null;
  const open = openRaw || !!active;
  const built = items.filter((i) => i.status === "built").length;
  return (
    <div data-arch-stages style={{
      pointerEvents: "auto", display: "flex", flexDirection: "column", gap: 4, maxWidth: 280,
      background: "color-mix(in oklab, var(--bg-node) 92%, transparent)", border: "1px solid var(--border-edge)",
      borderRadius: 8, padding: "8px 12px", fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)", color: "var(--text-secondary)",
    }}>
      <button data-arch-stages-toggle aria-expanded={open} onClick={() => { if (open) onActive(null); setOpen(!open); }} style={{
        display: "flex", alignItems: "center", gap: 4, color: "var(--text-muted)", background: "transparent", border: "none",
        padding: 0, cursor: "pointer", fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)",
      }}>
        <ListTodo size={16} strokeWidth={1.5} /> Roadmap · {built}/{items.length} built{active ? ` · ${active}` : ""}
        {open ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />}
      </button>
      {open && items.map((it, i) => {
        const on = active === it.id;
        return (
          <button key={it.id} data-arch-stage={it.id} data-active={on ? "true" : "false"} onClick={() => onActive(on ? null : it.id)}
            title={`${i + 1}. ${it.capability}\n${it.status}${it.builds?.length ? `\nbuilds ${it.builds.join(", ")}` : "\nsays nothing about what it builds"}`}
            style={{
              display: "flex", alignItems: "center", gap: 8, textAlign: "left", cursor: "pointer",
              background: on ? "var(--bg-node-hover)" : "transparent", border: `1px solid ${on ? "var(--border-edge)" : "transparent"}`,
              borderRadius: 4, padding: "0 4px", color: "var(--text-primary)", fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)",
            }}>
            <StatusGlyph status={it.status} size={16} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{i + 1}. {it.id}</span>
            <span style={{ color: "var(--text-muted)", flexShrink: 0 }}>{it.status}</span>
          </button>
        );
      })}
      {lit && (
        <span data-arch-stage-lit style={{ color: "var(--text-muted)", lineHeight: "16px" }}>
          {lit.boxes || lit.edges
            ? `${lit.stage}: ${lit.boxes} box${lit.boxes === 1 ? "" : "es"}${lit.edges ? `, ${lit.edges} edge${lit.edges === 1 ? "" : "s"}` : ""} lit`
            : items.find((x) => x.id === lit.stage)?.builds?.length ? `${lit.stage}: nothing it builds is on this map` : `${lit.stage} says nothing about what it builds`}
          {lit.unplaced.length ? `; not drawn here: ${lit.unplaced.slice(0, 4).join(", ")}${lit.unplaced.length > 4 ? ", …" : ""}` : ""}
        </span>
      )}
    </div>
  );
}
