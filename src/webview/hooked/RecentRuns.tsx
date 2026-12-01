// Earlier runs (2026-10-26, from field use: a stage's run, the record a person
// signs off at the gate, was gone once the next run began). Kept on the server
// under .vibegraph/hooked-runs/ (never committed), newest first; one opens
// read-only: its timeline, its chips, its diffs. Its snapshot is gone once it
// was accepted or rejected, so an earlier run can be read, not rolled back.

import React from "react";
import { CheckCircle2, XCircle, AlertTriangle, History } from "lucide-react";
import type { HookedRunListing } from "../../shared/hooked_run_wire";
import { openRun } from "./runStore";

const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.5 };
const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

export function RecentRuns({ runs }: { runs: HookedRunListing[] }) {
  if (!runs.length) return null;
  const s = { size: 16, strokeWidth: 1.5 } as const;
  return (
    <details data-hooked-recent={runs.length} style={{ borderTop: "1px solid var(--border-edge)", paddingTop: 8 }}>
      <summary style={{ cursor: "pointer", display: "flex", gap: 8, alignItems: "center", fontSize: "var(--fs-12)", fontWeight: 600 }}><History {...s} />Recent runs ({runs.length})</summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
        {runs.map((r) => (
          <button key={r.id} type="button" data-hooked-recent-item={r.id} onClick={() => openRun(r.id)} title="Open this run, read-only"
            style={{ display: "flex", gap: 8, alignItems: "flex-start", textAlign: "left", background: "none", border: "1px solid var(--border-edge)", borderRadius: 8, padding: 8, cursor: "pointer", color: "var(--text-primary)" }}>
            <span className="vg-keep-accent" style={{ display: "flex" }}>
              {r.status === "accepted" ? <CheckCircle2 {...s} color="var(--accent-thread)" /> : r.status === "rejected" || r.status === "failed" ? <XCircle {...s} color="var(--accent-error)" /> : <AlertTriangle {...s} color="var(--accent-warning)" />}
            </span>
            <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: "var(--fs-12)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.stage ? `stage ${r.stage}: ` : ""}{r.task}</span>
              <span style={small}>
                {r.status} · {when(r.startedAt)}{r.endedAt ? ` to ${when(r.endedAt).slice(11)}` : ""} · {r.files} file{r.files === 1 ? "" : "s"} changed
                {r.introduced ? ` · ${r.introduced} rule${r.introduced === 1 ? "" : "s"} newly violated` : ""}{r.costUsd != null ? ` · $${r.costUsd.toFixed(2)}` : ""}
              </span>
            </span>
          </button>
        ))}
      </div>
    </details>
  );
}
