// What a hooked run's session is doing, as timeline events (moved out of
// hooked_run.ts and widened 2026-10-26, from field use: a person drove the same
// work from a Claude Code conversation and from the Agent Manager, could follow
// every step in the first, and in the second saw tool calls folded into one row
// and asked whether the run had hung). Two sources make one timeline:
//   - Claude's stream-json: its narration, each tool call with its own
//     description and input, each call's result, its thinking, the session's
//     start (its id and the MCP servers it connected);
//   - VibeGraph's hook log (scripts/cli/hook_log.mjs), matched by session id:
//     what each message was sent, each edit's verdict.
// Unknown shapes are ignored: the evidence never depends on this parse.

import type { HookedRun, HookedRunEvent } from "../shared/hooked_run_wire.ts";

/** A line a session writes as `QUESTION: …` is a question for the person (hooked_framing.ts asks for it). */
export const QUESTION_RE = /^\s*QUESTION:\s*(.+)$/;

type Ev = Omit<HookedRunEvent, "at">;
export interface StreamResult { callId: string; ok: boolean; text: string; lines: number }
export interface StreamLine {
  events: Ev[];
  /** results of earlier tool calls, matched to them by the call's id */
  results: StreamResult[];
  /** the session's first line: its id, model and MCP servers */
  init?: { sessionId: string | null; model: string | null; mcpServers: Array<{ name: string; status: string }> };
  result?: HookedRun["result"];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const lineCount = (s: string) => (s ? s.split("\n").length : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** One tool call: its old one-line text (kept), and its parts for the timeline. */
/** One tool call as a timeline event. 2026-10-27: also the chat's tool cards (webview chat/ToolCard.tsx). */
export function toolEvent(c: { name?: unknown; input?: unknown; id?: unknown }): Ev {
  const name = String(c.name ?? "tool");
  const i = (c.input ?? {}) as Record<string, unknown>;
  const file = str(i.file_path) || str(i.notebook_path);
  let input = str(i.command) || file || str(i.pattern) || str(i.url) || str(i.path) || str(i.description) || str(i.query);
  if (name === "Grep" && str(i.path)) input = `${str(i.pattern)} in ${str(i.path)}`;
  if (!input && name.startsWith("mcp__")) input = JSON.stringify(i);
  const edits = Array.isArray(i.edits) ? (i.edits as Array<Record<string, unknown>>) : [];
  const delta = name === "Write" ? { plus: lineCount(str(i.content)), minus: 0 }
    : name === "Edit" ? { plus: lineCount(str(i.new_string)), minus: lineCount(str(i.old_string)) }
      : name === "MultiEdit" ? { plus: edits.reduce((n, e) => n + lineCount(str(e.new_string)), 0), minus: edits.reduce((n, e) => n + lineCount(str(e.old_string)), 0) }
        : null;
  return {
    kind: "tool", tool: name,
    text: clip(`${name}${input ? ` ${input.replace(/\s+/g, " ")}` : ""}`, 200),
    ...(name === "Bash" && str(i.description) ? { description: clip(str(i.description), 200) } : {}),
    ...(input ? { input: clip(input, 2000) } : {}),
    ...(typeof c.id === "string" ? { callId: c.id } : {}),
    ...(file ? { file } : {}),
    ...(delta ? { delta } : {}),
  };
}

/** A tool result's text: a string, or the text parts of a list. */
function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((x) => (x && typeof x === "object" && typeof (x as { text?: unknown }).text === "string" ? (x as { text: string }).text : "")).join("\n");
  return "";
}

/** One line of `--output-format stream-json`. */
export function parseStreamLine(line: string): StreamLine {
  let m: any;
  try { m = JSON.parse(line); } catch { return { events: [], results: [] }; }
  const events: Ev[] = [];
  const results: StreamResult[] = [];
  const content = Array.isArray(m?.message?.content) ? m.message.content : [];
  if (m?.type === "system" && m?.subtype === "init") {
    const servers = Array.isArray(m.mcp_servers) ? m.mcp_servers : [];
    return {
      events, results,
      init: {
        sessionId: typeof m.session_id === "string" ? m.session_id : null,
        model: typeof m.model === "string" ? m.model : null,
        mcpServers: servers.filter((s: any) => typeof s?.name === "string").map((s: any) => ({ name: s.name, status: String(s.status ?? "unknown") })),
      },
    };
  }
  if (m?.type === "assistant") {
    for (const c of content) {
      if (c?.type === "tool_use") events.push(toolEvent(c));
      else if (c?.type === "thinking" && typeof c.thinking === "string" && c.thinking.trim()) events.push({ kind: "thinking", text: clip(c.thinking.trim(), 4000) });
      else if (c?.type === "text" && typeof c.text === "string" && c.text.trim()) {
        // a `QUESTION: …` line is the person's to answer (hooked_framing.ts): its own
        // event, taken out first. 2026-10-26: the rest is kept whole (it was cut at
        // 800 characters, and a closing account ended mid-sentence)
        const lines = c.text.trim().split("\n");
        const rest = lines.filter((l: string) => !QUESTION_RE.test(l)).join("\n").trim();
        if (rest) events.push({ kind: "text", text: clip(rest, 20_000) });
        for (const l of lines) { const q = QUESTION_RE.exec(l); if (q) events.push({ kind: "question", text: clip(q[1].trim(), 600) }); }
      }
    }
  }
  if (m?.type === "user") {
    for (const c of content) {
      if (c?.type !== "tool_result" || typeof c.tool_use_id !== "string") continue;
      const text = resultText(c.content);
      results.push({ callId: c.tool_use_id, ok: c.is_error !== true, text: clip(text, 4000), lines: lineCount(text) });
    }
  }
  // A hook that blocks reaches Claude as text in the next user turn.
  const blob = content.map((c: any) => (typeof c?.content === "string" ? c.content : Array.isArray(c?.content) ? c.content.map((x: any) => x?.text ?? "").join(" ") : c?.text ?? "")).join(" ");
  // the post-edit block says "introduced a break of a stated rule" (since
  // 2026-10-01; the old "breaks" missed it), the Stop block "violates a stated rule"
  if ((m?.type === "user" || m?.type === "system") && /(break of|breaks|violates) a stated rule/.test(blob)) {
    const id = /\[(c\d+)[^\]]*\]/.exec(blob)?.[1];
    events.push({ kind: "blocked", text: `a VibeGraph hook blocked an edit${id ? ` (${id})` : ""}: Claude was told the rule and its reason`, ...(id ? { rules: [id] } : {}) });
  }
  if (m?.type === "result") {
    return {
      events, results,
      result: {
        text: typeof m.result === "string" ? m.result : null,
        costUsd: typeof m.total_cost_usd === "number" ? m.total_cost_usd : null,
        turns: typeof m.num_turns === "number" ? m.num_turns : null,
        durationMs: typeof m.duration_ms === "number" ? m.duration_ms : null,
        isError: m.is_error === true,
      },
    };
  }
  return { events, results };
}

type HookEntry = {
  at?: string; event?: string; chars?: number; file?: string; program?: string; outcome?: string; ranOut?: string; skipped?: string; checked?: number;
  routed?: Array<{ ep: string }>; deferred?: string[];
  sent?: { contracts?: string[]; rules?: string[]; skills?: string[] };
  findings?: { introduced?: Array<{ id: string; verdict: string; gates?: boolean }>; earlier?: number; blocked?: string[] };
};

/** One hook-log entry (scripts/cli/hook_log.mjs) as a timeline event, or null. */
export function hookLogEvent(e: HookEntry): Ev | null {
  if (e.ranOut) { // stopped by its time budget (scripts/cli/hook_budget.mjs): unchecked is said, never a silence
    const vg = e.event === "session-start" ? "session" : e.event === "prompt" ? "prompt" : e.event === "stop" ? "stop" : "edit";
    return { kind: "vg", vg, verdict: "advisory", text: `VibeGraph ran out of time at the ${e.event} hook (at ${e.ranOut}): nothing was checked or sent; the next command continues from there` };
  }
  if (e.event === "session-start") {
    return { kind: "vg", vg: "session", text: `VibeGraph oriented the session (${e.chars ?? 0} characters: the languages, entry points, stated rules and skills)` };
  }
  if (e.event === "prompt") {
    const s = e.sent ?? {};
    const routed = (e.routed ?? []).map((r) => r.ep);
    const parts = [s.contracts?.length ? `the contracts of ${s.contracts.join(", ")}` : "", s.rules?.length ? `rules ${s.rules.join(", ")}` : "", s.skills?.length ? `the skills of ${s.skills.join(", ")}` : ""].filter(Boolean);
    const text = parts.length ? `sent with the message: ${parts.join("; ")}`
      : routed.length ? `the message names ${routed.join(", ")}; nothing new to send` : "nothing new to send with the message";
    return {
      kind: "vg", vg: "prompt", text: `${text}${e.deferred?.length ? ` (held for the next message: ${e.deferred.join(", ")})` : ""}`,
      threads: [...new Set([...(s.contracts ?? []), ...routed])], rules: s.rules ?? [],
    };
  }
  if (e.event !== "post-edit" && e.event !== "stop") return null;
  const file = e.file && !e.file.startsWith("(") ? e.file : undefined;
  const where = e.event === "stop" ? "at the end of the turn" : `after the edit${file ? ` of ${file}` : e.program ? ` (${e.program})` : ""}`;
  if (!e.findings) return e.outcome === "block" && e.skipped ? { kind: "vg", vg: "edit", verdict: "blocked", text: `${where}: ${e.skipped}`, ...(file ? { file } : {}) } : null;
  const blocked = e.findings.blocked ?? [];
  const intro = e.findings.introduced ?? [];
  const verdict = blocked.length ? "blocked" : intro.length ? "advisory" : "pass";
  const n = typeof e.checked === "number" ? `the ${e.checked} stated rule${e.checked === 1 ? "" : "s"}` : "the stated rules";
  const text = verdict === "pass" ? `${where}: none of ${n} newly broken`
    : verdict === "blocked" ? `${where}: ${blocked.join(", ")} newly violated, so the ${e.event === "stop" ? "turn" : "edit"} was stopped`
      : `${where}: ${intro.map((x) => `${x.id} ${x.verdict}`).join(", ")} (advisory, not blocking)`;
  return {
    kind: "vg", vg: e.event === "stop" ? "stop" : "edit", verdict,
    text: `${text}${e.findings.earlier ? `; ${e.findings.earlier} found earlier` : ""}`,
    rules: [...new Set([...blocked, ...intro.map((x) => x.id)])], ...(file ? { file } : {}),
  };
}
