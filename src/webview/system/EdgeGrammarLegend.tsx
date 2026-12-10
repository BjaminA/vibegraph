// The edge grammar's legend (PLAN-M-EXPLAIN E4): only the marks the map's
// edges use, each swatch drawn by the same function that draws the edge
// (edge_marks.ts markSwatch), and a switch per channel. A channel switched off
// takes its marks off the map and out of this list.

import React from "react";
import type { ArchEdgeRecord } from "../../shared/protocol";
import { CHANNELS, legendMarks, type ChannelName } from "../../shared/edge_grammar";
import { markSwatch, SWATCH_H, SWATCH_W } from "../../shared/edge_marks";
import { setChannelOn, useEdgeChannels } from "./edgeGrammarState";

const CHANNEL_WORDS: Record<ChannelName, string> = { status: "status (line)", protection: "encryption (line form)", interaction: "interaction (ends)", checks: "checks (badges)" };
const VARS = {
  ["--em-line" as string]: "var(--text-secondary)", ["--em-bg" as string]: "var(--bg-canvas)", ["--em-badge" as string]: "var(--accent-thread)",
  ["--em-muted" as string]: "var(--text-muted)", ["--em-alarm" as string]: "var(--accent-error)",
} as React.CSSProperties;

export function EdgeGrammarLegend({ edges }: { edges: readonly ArchEdgeRecord[] }) {
  const on = useEdgeChannels();
  const marks = legendMarks(edges, on);
  return (
    <div data-edge-legend style={{ marginTop: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
        {CHANNELS.map((c) => (
          <label key={c} data-edge-channel-toggle={c} style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", color: "var(--text-secondary)" }}>
            <input type="checkbox" checked={on.has(c)} onChange={(e) => setChannelOn(c, e.currentTarget.checked)} style={{ margin: 0 }} />
            {CHANNEL_WORDS[c]}
          </label>
        ))}
      </div>
      {marks.map((m) => (
        <div key={m.id} data-edge-legend-mark={m.id} style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)" }}>
          <svg width={SWATCH_W} height={SWATCH_H} style={{ flex: "none", ...VARS }} aria-hidden dangerouslySetInnerHTML={{ __html: markSwatch(m) }} />
          {m.words}
        </div>
      ))}
      <div style={{ marginTop: 4, color: "var(--text-muted)" }}>hover a mark for its evidence; a mark with none is not drawn</div>
      <div data-edge-legend-alarm-scope style={{ color: "var(--text-muted)" }}>the "!" alarm: only between stated trust or zone groups</div>
    </div>
  );
}
