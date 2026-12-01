// The Agent Manager's DEFAULT path (2026-09-29; a CONVERSATION since 2026-10-16): one Claude Code session with
// the VibeGraph hooks — the arrangement h2h4 proved (every rule kept, at a
// tenth of the orchestrated run's time and cost). The server owns the run
// (src/server/hooked_runner.ts); this view starts it, shows what the session
// is doing, and puts the SERVER-collected evidence in front of the person who
// accepts or rejects it. Claude's own summary is shown as what it is: a
// self-report. The orchestrated run is one toggle away (AgentEngineToggle).
//
// 2026-10-26 (field use: the person could follow every step of the same work
// in a Claude Code conversation, and here saw tool calls folded into one row,
// a summary cut short, and a run that vanished while the map refreshed): the
// run is a timeline (hooked/Timeline.tsx), its end is chips (hooked/RunSummary.tsx),
// earlier runs stay (hooked/RecentRuns.tsx), and the run lives in a store
// outside this view (hooked/runStore.ts) so a remount never blanks it.

import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, AlertTriangle, CircleDot, Square, Send, ClipboardCheck, Compass, ArrowLeft } from "lucide-react";
import { bridge } from "./types";
import type { HookedRun, HookedRunFacts } from "../shared/hooked_run_wire";
import { useHookedRun, refreshHookedRun, closeRun } from "./hooked/runStore";
import { Timeline, Liveness, LevelSwitch, type Level } from "./hooked/Timeline";
import { Evidence } from "./hooked/Evidence";
import { RecentRuns } from "./hooked/RecentRuns";
import { usePassProgress } from "./usePassProgress";

const mono = "var(--font-mono)";
const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.5 };

export type AgentEngine = "hooked" | "orchestrated";
const ENGINE_KEY = "vg-agent-engine";
const LEVEL_KEY = "vg-run-level";

/** Which engine the panel shows: the hooked run by default, the legacy
 *  orchestrated one when chosen — or when a legacy run is still live, so it
 *  is never hidden behind the new default. */
export function useAgentEngine(legacyLive: boolean): [AgentEngine, (e: AgentEngine) => void] {
  const [engine, setEngineState] = useState<AgentEngine>(() => {
    if (legacyLive) return "orchestrated";
    if (pendingPrefill !== null) return "hooked"; // a task handed in is for this session
    let saved: string | null = null;
    try { saved = localStorage.getItem(ENGINE_KEY); } catch { /* no storage */ }
    // A viewer's own choice wins; else the server's (VG_AGENT_ENGINE).
    const first = saved ?? document.querySelector('meta[name="vg-agent-engine"]')?.getAttribute("content");
    return first === "orchestrated" ? "orchestrated" : "hooked";
  });
  const setEngine = (e: AgentEngine) => {
    setEngineState(e);
    try { localStorage.setItem(ENGINE_KEY, e); } catch { /* per-viewer convenience */ }
  };
  useEffect(() => {
    const toHooked = () => { if (!legacyLive) setEngineState("hooked"); };
    window.addEventListener(PREFILL_EVENT, toHooked);
    return () => window.removeEventListener(PREFILL_EVENT, toHooked);
  }, [legacyLive]);
  return [engine, setEngine];
}

export function AgentEngineToggle({ engine, onChange }: { engine: AgentEngine; onChange: (e: AgentEngine) => void }) {
  const btn = (e: AgentEngine, label: string, title: string) => (
    <button
      data-agent-engine={e}
      data-active={engine === e ? "true" : "false"}
      title={title}
      onClick={() => onChange(e)}
      style={{
        border: `1px solid ${engine === e ? "color-mix(in oklab, var(--accent-thread) 55%, transparent)" : "var(--border-edge)"}`,
        background: engine === e ? "color-mix(in oklab, var(--accent-thread) 16%, transparent)" : "transparent",
        color: engine === e ? "var(--accent-thread)" : "var(--text-secondary)",
        borderRadius: 4, padding: "4px 12px", cursor: "pointer", fontSize: "var(--fs-11)", fontFamily: mono,
      }}
    >{label}</button>
  );
  return (
    <div data-agent-engine-toggle style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      {btn("hooked", "Claude Code + hooks (recommended)", "One Claude Code session with the VibeGraph hooks: contracts, rules and skills delivered per prompt; every edit re-checked")}
      {btn("orchestrated", "Orchestrated (legacy)", "Plan → packets → workers → review: the earlier Agent Manager, kept as it was")}
    </div>
  );
}

const btnStyle = (accent: string): React.CSSProperties => ({
  background: `color-mix(in oklab, ${accent} 16%, transparent)`,
  border: `1px solid color-mix(in oklab, ${accent} 55%, transparent)`,
  borderRadius: 4, color: accent, padding: "4px 12px",
  cursor: "pointer", fontSize: "var(--fs-11)", fontFamily: mono, fontWeight: 600,
});

const STATUS_LABEL: Record<HookedRun["status"], string> = {
  running: "Claude is working", waiting: "waiting for you", collecting: "collecting the evidence",
  "awaiting-review": "ready for your review", accepted: "accepted", rejected: "rejected", failed: "failed",
};

function StatusLine({ run }: { run: HookedRun }) {
  const s = { size: 16, strokeWidth: 1.5 } as const;
  const icon = run.status === "accepted" ? <CheckCircle2 {...s} color="var(--accent-thread)" />
    : run.status === "rejected" || run.status === "failed" ? <XCircle {...s} color="var(--accent-error)" />
      : run.status === "awaiting-review" || run.status === "waiting" ? <AlertTriangle {...s} color="var(--accent-warning)" />
        : <CircleDot {...s} color="var(--accent-thread)" />;
  const t = run.totals;
  return (
    <div data-hooked-status={run.status} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: "var(--fs-12)" }}>
      <span className="vg-keep-accent" style={{ display: "flex" }}>{icon}</span>
      <span style={{ fontWeight: 600 }}>{STATUS_LABEL[run.status]}</span>
      <span style={{ ...small, fontFamily: mono }}>
        {run.stage ? `stage ${run.stage} · ` : ""}{run.model} · hooks {run.hooks === "project" ? "from the project's own settings" : "injected for this run"}
        {t ? ` · $${t.costUsd.toFixed(2)}${run.costCap ? ` of $${run.costCap}` : ""} · ${t.messages} message${t.messages === 1 ? "" : "s"} · ${t.turns} turns` : ""}
      </span>
    </div>
  );
}

/** When Claude ends a turn: answer it, add to the task, or finish for review. */
function Composer({ run }: { run: HookedRun }) {
  const [text, setText] = useState("");
  const lastYou = run.events.map((e) => e.kind).lastIndexOf("you");
  const asked = run.events.slice(lastYou + 1).some((e) => e.kind === "question");
  const spent = run.totals?.costUsd ?? 0;
  const over = run.costCap != null && spent >= run.costCap;
  const send = () => { if (text.trim() && !over) { bridge.postMessage({ type: "hooked-run-reply", payload: { text } } as never); setText(""); } };
  return (
    <div data-hooked-composer style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <textarea data-hooked-reply value={text} onChange={(e) => setText(e.target.value)} rows={3} disabled={over}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }}
        placeholder={asked ? "Answer Claude's question…  (Ctrl+Enter to send)" : "Reply, or add to the task…  (Ctrl+Enter to send)"}
        style={{ resize: "vertical", background: "var(--bg-canvas)", color: "var(--text-primary)", border: `1px solid ${asked ? "color-mix(in oklab, var(--accent-warning) 55%, transparent)" : "var(--border-edge)"}`, borderRadius: 8, padding: 8, fontFamily: "var(--font-ui)", fontSize: "var(--fs-12)" }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button data-hooked-send onClick={send} disabled={!text.trim() || over} style={{ ...btnStyle("var(--accent-thread)"), display: "flex", gap: 4, alignItems: "center", opacity: !text.trim() || over ? 0.5 : 1 }}><Send size={16} strokeWidth={1.5} />Send</button>
        <button data-hooked-finish onClick={() => bridge.postMessage({ type: "hooked-run-finish" } as never)} style={{ ...btnStyle("var(--accent-warning)"), display: "flex", gap: 4, alignItems: "center" }}><ClipboardCheck size={16} strokeWidth={1.5} />Finish and review</button>
        <span style={small}>{over ? `the $${run.costCap} cost cap is reached: finish and review` : "Claude is waiting for you; the session stays open until you finish it"}</span>
      </div>
    </div>
  );
}

/** What the run will be told about the project — before it starts. */
function Knows({ facts }: { facts: HookedRunFacts }) {
  const row = (label: string, value: React.ReactNode) => (
    <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 8, fontSize: "var(--fs-12)", lineHeight: 1.5 }}>
      <span style={{ color: "var(--text-muted)" }}>{label}</span><span style={{ color: "var(--text-primary)" }}>{value}</span>
    </div>
  );
  return (
    <div data-hooked-knows style={{ border: "1px solid var(--border-edge)", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: "var(--fs-12)", fontWeight: 600 }}><Compass size={16} strokeWidth={1.5} />What Claude will be told</span>
      {row("Objective", facts.objective ?? <span style={small}>none stated — the Plan panel sets one</span>)}
      {row("Stated rules", facts.rules ? `${facts.rules}, each sent with the thread it applies to; an edit that breaks one is stopped` : <span style={small}>none — the Rules panel states one</span>)}
      {facts.waiting > 0 && row("Waiting for you", `${facts.waiting} decision${facts.waiting === 1 ? "" : "s"} — Claude is told not to decide them`)}
      {facts.openQuestions.length > 0 && row("Open questions", facts.openQuestions.map((q) => q.id).join(", ") + " — Claude says if its work answers one")}
      {row("Direction", [facts.projectDirection ? `${facts.projectDirection} agreed rule${facts.projectDirection === 1 ? "" : "s"} of this project's own` : "", facts.direction.length ? `generic: ${facts.direction.join(", ")}` : ""].filter(Boolean).join(" · ") || <span style={small}>none yet — the Direction panel reads it from the code</span>)}
      {row("Tools", "the VibeGraph tools (thread brief, coverage, blast radius, dataflow, plan), none that spend extra tokens or start other agents; your own MCP servers are not started for a run")}
    </div>
  );
}

// 2026-10-26: a task handed in from elsewhere (the roadmap's "Build with Claude
// Code"), kept until this view is mounted to take it, then put in the box for
// the person to read and start; with the stage it builds
const PREFILL_EVENT = "vg-hooked-prefill";
let pendingPrefill: { text: string; stage?: string } | null = null;
export function prefillHookedTask(text: string, stage?: string): void {
  pendingPrefill = { text, ...(stage ? { stage } : {}) };
  window.dispatchEvent(new CustomEvent(PREFILL_EVENT));
}

function readLevel(): Level {
  try { const l = localStorage.getItem(LEVEL_KEY); return l === "detailed" || l === "raw" ? l : "compact"; } catch { return "compact"; }
}

/** One run: its status, its timeline, and its evidence once it has some. */
function RunBody({ run, level, live }: { run: HookedRun; level: Level; live: boolean }) {
  const reviewing = run.status === "awaiting-review";
  const passText = usePassProgress();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: "1px solid var(--border-edge)", paddingTop: 12 }}>
      <StatusLine run={run} />
      {run.note && <span data-hooked-note style={small}>{run.note}</span>}
      {live && passText && <span data-hooked-map-refresh style={small}>Updating the map ({passText}): the run continues.</span>}
      <Liveness run={run} onStop={() => bridge.postMessage({ type: "hooked-run-stop" } as never)} />
      <Timeline run={run} level={level} />
      {run.status === "waiting" && <Composer run={run} />}
      {(run.status === "running" || run.status === "waiting") && (
        <div><button data-hooked-stop onClick={() => bridge.postMessage({ type: "hooked-run-stop" } as never)} style={{ ...btnStyle("var(--accent-error)"), display: "flex", gap: 4, alignItems: "center" }}>
          <Square size={16} strokeWidth={1.5} />Stop
        </button></div>
      )}
      {(reviewing || run.status === "accepted" || run.status === "rejected") && <Evidence run={run} />}
      {reviewing && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button data-hooked-accept onClick={() => bridge.postMessage({ type: "hooked-run-decide", payload: { accept: true } } as never)} style={btnStyle("var(--accent-thread)")}>Accept — keep the changes</button>
          <button data-hooked-reject onClick={() => bridge.postMessage({ type: "hooked-run-decide", payload: { accept: false } } as never)} style={btnStyle("var(--accent-error)")}>Reject — restore the snapshot</button>
        </div>
      )}
    </div>
  );
}

export function HookedRunView({ taskInput }: { taskInput: (value: string, onChange: (v: string) => void) => React.ReactNode }) {
  const state = useHookedRun();
  const [task, setTask] = useState("");
  const [stage, setStage] = useState<string | null>(null);
  const [level, setLevelState] = useState<Level>(readLevel);
  const setLevel = (l: Level) => { setLevelState(l); try { localStorage.setItem(LEVEL_KEY, l); } catch { /* per-viewer */ } };
  useEffect(() => {
    const take = () => { if (pendingPrefill !== null) { setTask(pendingPrefill.text); setStage(pendingPrefill.stage ?? null); pendingPrefill = null; } };
    take();
    window.addEventListener(PREFILL_EVENT, take);
    return () => window.removeEventListener(PREFILL_EVENT, take);
  }, []);
  useEffect(() => { refreshHookedRun(); }, []);
  const run = state.run;
  const live = run?.status === "running" || run?.status === "waiting" || run?.status === "collecting";
  const reviewing = run?.status === "awaiting-review";
  const start = () => { if (task.trim()) bridge.postMessage({ type: "hooked-run-start", payload: { task, ...(stage ? { stage } : {}) } } as never); };

  if (state.viewing) {
    return (
      <div data-hooked-run data-hooked-viewing={state.viewing.id} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" data-hooked-back onClick={closeRun} style={{ ...btnStyle("var(--text-secondary)"), display: "flex", gap: 4, alignItems: "center" }}><ArrowLeft size={16} strokeWidth={1.5} />Back</button>
          <span style={small}>An earlier run, read-only. Its snapshot was dropped when it was decided, so it can be read, not rolled back.</span>
          <LevelSwitch level={level} onChange={setLevel} />
        </div>
        <RunBody run={state.viewing} level={level} live={false} />
      </div>
    );
  }
  return (
    <div data-hooked-run style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {!live && !reviewing && (
        <>
          <span style={{ ...small, fontSize: "var(--fs-12)" }}>
            A conversation with one Claude Code session that has VibeGraph's hooks: each message brings the contracts, stated rules and
            skills of the threads it names, every edit is re-checked, and when Claude needs a decision it asks you here. The project is
            snapshotted first; when you finish, you see the changes and the checks, then accept or reject.
          </span>
          {state.facts && <Knows facts={state.facts} />}
          {taskInput(task, setTask)}
          {stage && <span data-hooked-stage={stage} style={small}>Builds roadmap stage {stage}. <button type="button" onClick={() => setStage(null)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text-muted)", textDecoration: "underline dotted", fontSize: "var(--fs-11)" }}>not a stage</button></span>}
          <div><button data-hooked-start onClick={start} style={btnStyle("var(--accent-thread)")}>Start with Claude Code</button></div>
        </>
      )}
      {state.error && <span data-hooked-error style={{ fontSize: "var(--fs-11)", color: "var(--accent-error)" }}>{state.error}</span>}
      {run && <div style={{ display: "flex", justifyContent: "flex-end" }}><LevelSwitch level={level} onChange={setLevel} /></div>}
      {run && <RunBody run={run} level={level} live={live} />}
      <RecentRuns runs={state.recent ?? []} />
    </div>
  );
}
