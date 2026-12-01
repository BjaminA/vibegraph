// The run as a timeline (2026-10-26, from field use: in a Claude Code
// conversation a person sees each step as it happens; in the Agent Manager
// they saw tool calls folded into one row, and asked whether the run had
// hung). One line per step, compact by default; Detailed opens each step's
// input and output; Raw shows the event as stored. Claude's steps and
// VibeGraph's (the snapshot, what each message was sent, each edit's check,
// the gate) interleave by time. A file, a rule or a thread is a link.

import React, { useEffect, useRef, useState } from "react";
import {
  Terminal, FileText, Pencil, Search, Globe, Wrench, Bot, User, HelpCircle, XCircle, ShieldCheck, ShieldAlert,
  Brain, Network, Info,
} from "lucide-react";
import type { HookedRun, HookedRunEvent } from "../../shared/hooked_run_wire";
import { requestFocus } from "../panels/Chip";

export type Level = "compact" | "detailed" | "raw";

const mono = "var(--font-mono)";
const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.5 };
const ico = { size: 16, strokeWidth: 1.5, style: { flexShrink: 0, marginTop: 1 } } as const;
const linkStyle: React.CSSProperties = { background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--accent-thread)", fontFamily: mono, fontSize: "var(--fs-11)", textDecoration: "underline dotted" };

/** A file in the project opens in the code view; a rule in the Rules panel; a thread in the thread view. */
export function FileLink({ file }: { file: string }) {
  return <button type="button" data-hooked-link="file" style={linkStyle} title="Open in the code view" onClick={() => requestFocus({ kind: "path", id: file })}>{file}</button>;
}
function RuleLinks({ ids }: { ids?: string[] }) {
  if (!ids?.length) return null;
  return <>{ids.map((id) => <button key={id} type="button" data-hooked-link="rule" style={{ ...linkStyle, marginLeft: 4 }} title="Open the rule" onClick={() => requestFocus({ kind: "rule", id: id.replace(/^plan:/, "") })}>{id}</button>)}</>;
}
function ThreadLinks({ ids }: { ids?: string[] }) {
  if (!ids?.length) return null;
  return <>{ids.slice(0, 4).map((id) => <button key={id} type="button" data-hooked-link="thread" style={{ ...linkStyle, marginLeft: 4 }} title="Open the thread" onClick={() => requestFocus({ kind: "process", id })}>{id}</button>)}</>;
}

/** A path the session used, as the project sees it (absolute paths inside it are made relative). */
const relFile = (file: string | undefined, root: string | undefined) => {
  if (!file) return undefined;
  const f = file.replace(/\\/g, "/");
  const r = root?.replace(/\\/g, "/").replace(/\/$/, "");
  return r && f.startsWith(`${r}/`) ? f.slice(r.length + 1) : f.startsWith("/") ? undefined : f;
};

const firstLine = (s: string, n = 90) => { const l = s.split("\n").find((x) => x.trim()) ?? ""; return l.length > n ? `${l.slice(0, n - 1)}…` : l; };

function toolIcon(tool: string) {
  if (tool === "Bash") return <Terminal {...ico} />;
  if (tool === "Read") return <FileText {...ico} />;
  if (tool === "Edit" || tool === "Write" || tool === "MultiEdit" || tool === "NotebookEdit") return <Pencil {...ico} />;
  if (tool === "Grep" || tool === "Glob") return <Search {...ico} />;
  if (tool === "WebFetch" || tool === "WebSearch") return <Globe {...ico} />;
  if (tool.startsWith("mcp__vibegraph__")) return <Network {...ico} />;
  return <Wrench {...ico} />;
}

/** What a tool call did, in a line a person reads. */
function toolLine(e: HookedRunEvent, root?: string): React.ReactNode {
  const tool = e.tool ?? e.text.split(" ")[0];
  const file = relFile(e.file, root);
  const d = e.delta;
  const size = d ? ` (+${d.plus}${d.minus ? ` −${d.minus}` : ""})` : "";
  if (tool === "Bash") return <>{e.description ?? "Ran"} <code style={{ fontFamily: mono }}>{firstLine(e.input ?? "", 80)}</code></>;
  if (tool === "Read") return <>Read {file ? <FileLink file={file} /> : e.input}</>;
  if (tool === "Edit" || tool === "MultiEdit") return <>Edited {file ? <FileLink file={file} /> : e.input}{size}</>;
  if (tool === "Write") return <>Wrote {file ? <FileLink file={file} /> : e.input}{size}</>;
  if (tool === "Grep" || tool === "Glob") return <>Searched for <code style={{ fontFamily: mono }}>{firstLine(e.input ?? "", 80)}</code></>;
  if (tool.startsWith("mcp__vibegraph__")) return <>VibeGraph: {tool.slice("mcp__vibegraph__vibegraph_".length).replace(/_/g, " ") || tool} <span style={small}>{firstLine(e.input ?? "", 60)}</span></>;
  if (tool === "Task" || tool === "Agent") return <>Started a sub-agent: {e.input}</>;
  return <>{tool} <span style={small}>{firstLine(e.input ?? "", 80)}</span></>;
}

const resultNote = (e: HookedRunEvent) => {
  if (!e.result) return null;
  if (!e.result.ok) return <span style={{ color: "var(--accent-error)" }}> · failed: {firstLine(e.result.text, 70)}</span>;
  if (e.tool === "Bash" && e.result.text.trim()) return <span style={small}> · {firstLine(e.result.text.split("\n").filter((l) => l.trim()).at(-1) ?? "", 70)}</span>;
  if (e.tool === "Read" || e.tool === "Grep" || e.tool === "Glob") return <span style={small}> · {e.result.lines} line{e.result.lines === 1 ? "" : "s"}</span>;
  return null;
};

const pre: React.CSSProperties = {
  margin: "4px 0 0", maxHeight: 220, overflow: "auto", background: "var(--bg-canvas)", border: "1px solid var(--border-edge)",
  borderRadius: 4, padding: 8, fontFamily: mono, fontSize: "var(--fs-11)", color: "var(--text-secondary)", whiteSpace: "pre-wrap", wordBreak: "break-word",
};

/** The session's closing summary block reads as chips at the end, not as JSON here. */
const withoutBlock = (t: string) => t.replace(/```vg-run-summary[\s\S]*?```/g, "(the summary block: shown as chips at the end)").trim();

const bubble = (accent: string | null): React.CSSProperties => ({
  border: `1px solid ${accent ? `color-mix(in oklab, ${accent} 45%, transparent)` : "var(--border-edge)"}`,
  background: accent ? `color-mix(in oklab, ${accent} 10%, transparent)` : "var(--bg-canvas)",
  borderRadius: 8, padding: "8px 12px", display: "flex", gap: 8, alignItems: "flex-start", maxWidth: "88%",
  fontSize: "var(--fs-12)", lineHeight: 1.5, color: "var(--text-primary)",
});
const row: React.CSSProperties = { display: "flex", gap: 8, alignItems: "flex-start", fontSize: "var(--fs-12)", lineHeight: 1.5, color: "var(--text-primary)" };

/** One tool call as a line: what it did in words, its file a link, its
 *  result's gist. 2026-10-27: the chat's tool cards draw it too (chat/ToolCard.tsx). */
export function ToolLine({ e, root, running = true }: { e: HookedRunEvent; root?: string; running?: boolean }) {
  return <span data-hooked-event="tool" data-hooked-tool={e.tool} style={{ ...row, color: "var(--text-secondary)" }}>{toolIcon(e.tool ?? "")}<span>{toolLine(e, root)}{resultNote(e)}{running && !e.result && <span style={small}> · running</span>}</span></span>;
}

function Step({ e, level, run, root }: { e: HookedRunEvent; level: Level; run: HookedRun; root?: string }) {
  if (level === "raw") return <pre data-hooked-raw style={pre}>{JSON.stringify(e, null, 2)}</pre>;
  const text = <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{e.kind === "text" ? withoutBlock(e.text) : e.text}</span>;
  switch (e.kind) {
    case "tool": {
      const line = <ToolLine e={e} root={root} />;
      if (level === "compact") return line;
      return (
        <details data-hooked-detail>
          <summary style={{ cursor: "pointer", listStyle: "none" }}>{line}</summary>
          {e.input && <pre style={pre}>{e.input}</pre>}
          {e.result && <pre style={{ ...pre, borderColor: e.result.ok ? "var(--border-edge)" : "var(--accent-error)" }}>{e.result.text || "(no output)"}{e.result.lines > 60 ? `\n… ${e.result.lines} lines in all` : ""}</pre>}
        </details>
      );
    }
    case "vg": {
      const color = e.verdict === "blocked" ? "var(--accent-warning)" : "var(--text-muted)";
      const file = relFile(e.file, root);
      return (
        <span data-hooked-event="vg" data-hooked-vg={e.vg} data-hooked-verdict={e.verdict} style={{ ...row, color, fontSize: "var(--fs-11)", fontFamily: mono }}>
          {e.verdict === "blocked" ? <ShieldAlert {...ico} /> : e.verdict === "pass" ? <ShieldCheck {...ico} /> : <Info {...ico} />}
          <span>{e.text}{file && !e.text.includes(file) ? <> <FileLink file={file} /></> : null}<RuleLinks ids={e.rules} /><ThreadLinks ids={e.threads} /></span>
        </span>
      );
    }
    case "thinking":
      return (
        <details data-hooked-event="thinking" style={{ ...small, fontStyle: "italic" }}>
          <summary style={{ cursor: "pointer", display: "flex", gap: 8 }}><Brain {...ico} />thinking: {firstLine(e.text, 100)}</summary>
          {level === "detailed" && <div style={{ ...pre, fontStyle: "normal" }}>{e.text}</div>}
        </details>
      );
    case "blocked": return <span data-hooked-event="blocked" style={{ ...row, color: "var(--accent-warning)", fontSize: "var(--fs-11)", fontFamily: mono }}><ShieldAlert {...ico} />{e.text}<RuleLinks ids={e.rules} /></span>;
    case "you": return <div data-hooked-event="you" style={{ ...bubble("var(--accent-thread)"), alignSelf: "flex-end" }}><User {...ico} color="var(--accent-thread)" />{text}</div>;
    case "question": return (
      <div data-hooked-event="question" className="vg-keep-accent" style={{ ...bubble("var(--accent-warning)"), alignSelf: "flex-start", flexDirection: "column", gap: 4 }}>
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: "var(--fs-11)", fontWeight: 600, color: "var(--accent-warning)" }}><HelpCircle {...ico} />Claude asks you</span>{text}
      </div>
    );
    case "error": return <span data-hooked-event="error" style={{ ...row, color: "var(--accent-error)", fontSize: "var(--fs-11)", fontFamily: mono }}><XCircle {...ico} />{e.text}</span>;
    default: return <div data-hooked-event="text" style={{ ...bubble(null), alignSelf: "flex-start" }}><Bot {...ico} color="var(--text-muted)" />{text}</div>;
  }
}

/** A clock for "12 s ago", ticking only while it is shown. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

const ago = (ms: number) => (ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
export const STALL_MS = 3 * 60_000;

/** Is the session alive: the last step, what it is doing now, and a stall after three minutes of nothing. */
export function Liveness({ run, onStop }: { run: HookedRun; onStop: () => void }) {
  const live = run.status === "running";
  const now = useNow(live);
  if (!live) return null;
  const last = run.events.at(-1);
  const since = now - Date.parse(last?.at ?? run.startedAt);
  const started = run.events.some((e) => e.vg === "session");
  const doing = !started ? `starting Claude Code (${ago(now - Date.parse(run.startedAt))})`
    : last?.kind === "tool" && !last.result ? `running ${last.tool ?? "a tool"}`
      : "thinking";
  return (
    <div data-hooked-liveness style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={small}><span className="vg-relink-dot" /> {doing} · last step {ago(since)} ago</span>
      {since > STALL_MS && (
        <div data-hooked-stall className="vg-keep-accent" style={{ ...bubble("var(--accent-warning)"), maxWidth: "100%", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: "var(--fs-12)", fontWeight: 600, color: "var(--accent-warning)" }}>No step for {ago(since)}</span>
          <span style={small}>The last was: {last ? firstLine(last.text, 120) : "the start"}. A long step can take this long; a session that stopped answering looks the same from here.</span>
          <div><button type="button" data-hooked-stall-stop onClick={onStop} style={{ ...linkStyle, color: "var(--accent-error)" }}>Stop the run</button></div>
        </div>
      )}
    </div>
  );
}

export function Timeline({ run, level, root }: { run: HookedRun; level: Level; root?: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [run.events.length]);
  return (
    <div data-hooked-events data-hooked-level={level} role="log" aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 520, overflowY: "auto", paddingRight: 4 }}>
      <div data-hooked-event="you" style={{ ...bubble("var(--accent-thread)"), alignSelf: "flex-end" }}><User {...ico} color="var(--accent-thread)" /><span style={{ whiteSpace: "pre-wrap" }}>{run.task}</span></div>
      {run.told && (
        <details data-hooked-told style={small}>
          <summary style={{ cursor: "pointer" }}>What Claude was told at the start of this run</summary>
          <div style={pre}>{run.told}</div>
        </details>
      )}
      {run.events.map((e, i) => <Step key={i} e={e} level={level} run={run} root={root} />)}
      <div ref={end} />
    </div>
  );
}

export function LevelSwitch({ level, onChange }: { level: Level; onChange: (l: Level) => void }) {
  const b = (l: Level, label: string) => (
    <button type="button" key={l} data-hooked-level-pick={l} aria-pressed={level === l} onClick={() => onChange(l)}
      style={{ background: level === l ? "var(--bg-node)" : "none", border: "1px solid var(--border-edge)", borderRadius: 4, padding: "4px 8px", cursor: "pointer", color: level === l ? "var(--text-primary)" : "var(--text-muted)", fontSize: "var(--fs-11)" }}>{label}</button>
  );
  return <div data-hooked-levels style={{ display: "flex", gap: 4 }}>{b("compact", "Compact")}{b("detailed", "Detailed")}{b("raw", "Raw")}</div>;
}
