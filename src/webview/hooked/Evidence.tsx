// What VibeGraph collected when a run's session ended (moved out of
// HookedRunView.tsx 2026-10-26): the summary as chips first (RunSummary.tsx),
// then the stated rules in full, each file's diff, the tests that reach the
// changes, what the snapshot left out, and Claude's own account, whole.

import React, { useState } from "react";
import type { HookedRun } from "../../shared/hooked_run_wire";
import { RunSummaryChips } from "./RunSummary";
import { FileLink } from "./Timeline";

const mono = "var(--font-mono)";
const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.5 };
const head: React.CSSProperties = { fontSize: "var(--fs-12)", fontWeight: 600, marginBottom: 4 };

export function Evidence({ run }: { run: HookedRun }) {
  const changes = run.changes ?? [];
  const introduced = run.check?.introduced ?? [];
  const [whole, setWhole] = useState(false);
  return (
    <div data-hooked-evidence style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={small}>Collected by VibeGraph after the session ended, not Claude's account of itself; a chip marked claimed is the session's word alone.</div>
      <RunSummaryChips run={run} />
      <div data-hooked-checks>
        <div style={head}>Stated rules</div>
        {introduced.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {introduced.map((t) => <span key={t} data-hooked-introduced style={{ fontSize: "var(--fs-11)", color: "var(--accent-error)", fontFamily: mono }}>newly violated: {t}</span>)}
          </div>
        ) : (
          <span data-hooked-rules-clean style={{ fontSize: "var(--fs-11)", color: "var(--accent-thread)", fontFamily: mono }}>
            {run.check?.rows.length ? `no stated rule newly violated (${run.check.rows.length} clause(s) checked)` : "no checkable rule is stated for this project"}
          </span>
        )}
        {!!run.check?.inherited && <div style={small}>{run.check.inherited} violation(s) were already there before the run.</div>}
        {!!run.check?.fixed.length && <div style={small}>Fixed by the run: {run.check.fixed.join(", ")}.</div>}
        {/* 2026-10-16: the run changed the rules themselves; checked above against the rules as they stood */}
        {!!run.check?.rulesChanged?.length && (
          <div data-hooked-rules-changed style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4 }}>
            <span style={{ fontSize: "var(--fs-11)", color: "var(--accent-warning)", fontWeight: 600 }}>The run changed the stated rules: checked above against the rules as they stood before it; Reject puts them back</span>
            {run.check.rulesChanged.map((t) => <span key={t} style={{ fontSize: "var(--fs-11)", color: "var(--accent-warning)", fontFamily: mono }}>{t}</span>)}
          </div>
        )}
      </div>
      <div data-hooked-changes>
        <div style={head}>{changes.length} file(s) changed</div>
        {changes.map((c) => (
          <details key={c.file} data-hooked-change={c.file} style={{ marginBottom: 4 }}>
            <summary style={{ cursor: "pointer", fontFamily: mono, fontSize: "var(--fs-11)" }}>
              <span style={{ color: c.status === "added" ? "var(--accent-thread)" : c.status === "deleted" ? "var(--accent-error)" : "var(--text-primary)" }}>{c.status}</span> {c.status === "deleted" ? c.file : <FileLink file={c.file} />}
              {c.stated && <span data-hooked-stated style={{ color: "var(--accent-warning)" }}> · what the project states (a person's decision)</span>}
            </summary>
            {c.diff && (
              <pre style={{ margin: "4px 0 0", maxHeight: 240, overflow: "auto", background: "var(--bg-canvas)", border: "1px solid var(--border-edge)", borderRadius: 4, padding: 8, fontFamily: mono, fontSize: "var(--fs-11)", color: "var(--text-secondary)" }}>{c.diff}</pre>
            )}
          </details>
        ))}
      </div>
      <div data-hooked-tests style={small}>
        {run.tests?.length ? `Discovered tests that reach the changes: ${run.tests.join(", ")}.` : "No discovered test reaches the changed files."}
      </div>
      {!!run.snapshot?.left?.length && (
        <div data-hooked-left style={small}>Not in the snapshot, so not compared and left as they are by Reject: {run.snapshot.left.join(", ")}.</div>
      )}
      {run.result?.text && (
        <div data-hooked-self-report>
          <div style={head}>Claude's summary <span style={small}>(a self-report)</span></div>
          {/* 2026-10-26: whole, never cut; long ones scroll, or open in full */}
          <div style={{ fontSize: "var(--fs-11)", color: "var(--text-secondary)", whiteSpace: "pre-wrap", lineHeight: 1.5, ...(whole ? {} : { maxHeight: 320, overflowY: "auto" }) }}>{run.result.text}</div>
          {run.result.text.length > 1200 && <button type="button" data-hooked-self-report-whole onClick={() => setWhole((w) => !w)} style={{ background: "none", border: "none", padding: 0, marginTop: 4, cursor: "pointer", color: "var(--accent-thread)", fontSize: "var(--fs-11)" }}>{whole ? "Scroll it" : "Show it all"}</button>}
        </div>
      )}
    </div>
  );
}
