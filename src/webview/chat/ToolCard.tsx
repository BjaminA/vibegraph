// M-CHAT-POLISH.4 — the chat's tool activity card, extracted from
// ChatPanel (with M2's store extraction this brings ChatPanel back
// under the 500-line rule).
//
// A card reads in one second at rest: the call as a line (2026-10-27: the
// Agent Manager timeline's own, so the chat and a run read alike: "Edited
// app.py (+3 −1)" with the file a link, "Ran the tests: npm test"), and
// the M1 spinner→check lifecycle. The full input (pretty-printed args /
// whole command) and the result message are one click away behind the
// chevron: detail on demand, never in the way.
import React, { useState } from "react";
import { AlertCircle, Check, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import type { ToolSegment } from "./chat_store";
import type { HookedRunEvent } from "../../shared/hooked_run_wire";
import { toolEvent } from "../../server/hooked_stream";
import { ToolLine } from "../hooked/Timeline";

/** One-line argument summary per tool — the first thing a human wants
 * to know ("which file?", "what command?"), never the whole payload. */
export function toolSummary(name: string, input: Record<string, unknown>): string | null {
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const tail = (v: unknown) => {
    const str = s(v);
    return str ? str.split("/").pop() ?? str : null;
  };
  switch (name) {
    case "Bash": {
      // 2026-10-26: Claude's own one-line description first, as the Agent Manager's timeline reads
      const d = s(input.description), c = s(input.command);
      return d && c ? `${d} · ${c}` : c ?? d;
    }
    case "Read":
    case "Write":
    case "Edit":
    case "NotebookEdit":
      return tail(input.file_path ?? input.filePath ?? input.notebook_path);
    case "Grep":
      return s(input.pattern);
    case "Glob":
      return s(input.pattern) ?? s(input.path);
    case "WebFetch":
    case "WebSearch":
      return s(input.url) ?? s(input.query);
    case "rename_symbol":
      return input.oldName && input.newName ? `${input.oldName} → ${input.newName}` : null;
    default: {
      // CST ops + vibegraph tools all address a node/entry point.
      const nodeish = s(input.nodeId) ?? s(input.entryPointId) ?? s(input.anchorNodeId);
      if (nodeish) return nodeish.split("/").pop() ?? nodeish;
      return tail(input.file_path ?? input.filePath ?? input.path);
    }
  }
}

/** The expanded detail: the whole command verbatim for Bash, pretty
 * JSON for everything else. */
function fullInput(name: string, input: Record<string, unknown>): string {
  if (name === "Bash" && typeof input.command === "string") return input.command;
  try {
    return JSON.stringify(input, null, 2);
  } catch {
    return String(input);
  }
}

/** 2026-10-27: a chat tool call as the Agent Manager's timeline reads one
 *  (hooked/Timeline.tsx ToolLine, through the stream's own `toolEvent`). The
 *  chat's vibegraph tools arrive without the MCP prefix the timeline names. */
function asEvent(seg: ToolSegment): HookedRunEvent {
  const name = seg.name.startsWith("vibegraph_") ? `mcp__vibegraph__${seg.name}` : seg.name;
  const { file: _absolute, ...ev } = toolEvent({ name, input: seg.input });
  return {
    at: "", ...ev, input: ev.input || toolSummary(seg.name, seg.input) || undefined, ...(seg.file ? { file: seg.file } : {}),
    ...(seg.success !== undefined ? { result: { ok: seg.success, text: seg.message ?? "", lines: seg.message ? seg.message.split("\n").length : 0 } } : {}),
  };
}

export function ToolCard({ seg }: { seg: ToolSegment }) {
  const [expanded, setExpanded] = useState(false);
  const done = seg.success !== undefined;
  const ok = seg.success === true;
  const accent = done ? (ok ? "var(--accent-thread)" : "var(--accent-error)") : "var(--type-call)";
  const summary = toolSummary(seg.name, seg.input);
  const hasDetail = Object.keys(seg.input ?? {}).length > 0 || !!seg.message;

  return (
    <div
      data-chat-tool
      data-chat-tool-name={seg.name}
      data-state={!done ? "running" : ok ? "ok" : "error"}
      style={{
        margin: "4px 0",
        padding: "6px 10px",
        background: `color-mix(in oklab, ${accent} 5%, transparent)`,
        border: `1px solid color-mix(in oklab, ${accent} 20%, transparent)`,
        borderRadius: 6,
        fontSize: "var(--fs-11)",
        fontFamily: "var(--font-mono)",
        color: accent,
      }}
    >
      <div
        data-chat-tool-expand
        onClick={hasDetail ? () => setExpanded((e) => !e) : undefined}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          cursor: hasDetail ? "pointer" : "default",
        }}
        title={hasDetail ? (expanded ? "Hide the full input" : "Show what Claude ran") : undefined}
      >
        {hasDetail &&
          (expanded ? (
            <ChevronDown size={14} strokeWidth={1.5} style={{ flexShrink: 0, opacity: 0.7 }} />
          ) : (
            <ChevronRight size={14} strokeWidth={1.5} style={{ flexShrink: 0, opacity: 0.7 }} />
          ))}
        {/* the timeline's line: "Edited app.py (+3 −1)", "Ran the tests: npm test · 3 passed" */}
        <span
          data-chat-tool-summary
          style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, flex: 1 }}
          title={summary ?? seg.name}
        >
          <ToolLine e={asEvent(seg)} running={false} />
        </span>
        <span
          style={{
            marginLeft: "auto",
            opacity: done ? 1 : 0.5,
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            flexShrink: 0,
          }}
        >
          {!done ? (
            <Loader2 size={16} strokeWidth={1.5} className="vg-spin" />
          ) : ok ? (
            <span className="vg-tool-settle" style={{ display: "inline-flex" }}>
              <Check size={16} strokeWidth={1.5} />
            </span>
          ) : (
            <span className="vg-tool-settle" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <AlertCircle size={16} strokeWidth={1.5} />
              {seg.message ?? "failed"}
            </span>
          )}
        </span>
      </div>

      {expanded && (
        <div data-chat-tool-detail style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
          <pre
            className="vg-code-wrap"
            style={{
              margin: 0,
              padding: 8,
              fontSize: "var(--fs-11)",
              fontFamily: "var(--font-mono)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-edge)",
              borderRadius: 6,
              background: "color-mix(in oklab, var(--bg-canvas) 60%, transparent)",
              maxHeight: 200,
              overflowY: "auto",
            }}
          >
            {fullInput(seg.name, seg.input)}
          </pre>
          {seg.message && ok && (
            <pre
              className="vg-code-wrap"
              style={{
                margin: 0,
                padding: 8,
                fontSize: "var(--fs-11)",
                fontFamily: "var(--font-mono)",
                color: "var(--text-muted)",
                border: "1px solid var(--border-edge)",
                borderRadius: 6,
                maxHeight: 120,
                overflowY: "auto",
              }}
            >
              {seg.message}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
