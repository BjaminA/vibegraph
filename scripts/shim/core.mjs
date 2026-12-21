/**
 * The shim core: a model that is not Claude, behind the `claude -p` contract.
 *
 * VibeGraph spawns every one-shot reasoning job and every work-run worker
 * as `claude -p … <prompt>` and reads `{result}` JSON back. A shim accepts
 * that exact argv, runs the prompt against another model service (tool
 * calling included, through the run's MCP endpoint), and prints the same
 * JSON, so no call site in the server changes when a tier is routed away
 * from Claude.
 *
 * What differs between services is the WIRE: how a conversation, a tool
 * definition, a tool call and a tool result are spelled over HTTP. A shim
 * is this core plus one wire (vg_ollama_shim.mjs, vg_openai_shim.mjs).
 *
 * A wire is an object holding one conversation:
 *   user(text)                    append a user message
 *   send(tools, { final })        one model turn → { text, calls: [{ id?, name, args }] }
 *                                 (`final` = the report turn: no tool may run after it)
 *   result(call, text)            append a tool's result; a call with no `id`
 *                                 was WRITTEN AS TEXT by the model, not made
 *   usage?()                      token counts for the result JSON
 * `tools` are neutral: [{ name, description, parameters }], names already
 * carrying the `mcp__vibegraph__` prefix the prompts use.
 *
 * Contract honoured (what the callers pass):
 *   -p  --output-format json  --strict-mcp-config
 *   --mcp-config '<json>'     the vibegraph MCP server (may be empty)
 *   --dangerously-skip-permissions
 *   --allowedTools A,B        `Read`, `Glob`, `Grep` named here are offered as
 *                             read-only file tools confined to the folder the
 *                             shim runs in (file_tools.mjs); nothing else is
 *   --disallowedTools A,B     a shim has NO tool that writes or runs; the
 *                             only other tools it can ever call are the MCP
 *                             ones, which is the floor the flag exists for.
 *                             A file tool named here is not offered
 *   --max-turns N             the tool-call loop budget (default 25)
 *   --model / --effort        claude-only; accepted and ignored
 *   [--] <prompt>             the prompt is the LAST positional; with none, stdin
 *
 * Output: `{"result": "<final text>", "is_error": false, "session_id": "…"}`
 * on stdout, exit 0. An unreachable endpoint or a model error exits 1 with
 * the reason on stderr; callers already treat a non-zero exit as "no
 * result" and stay honest (an unavailable brief, an escalated packet).
 *
 * The loop ends when the model answers without tool calls, or when the
 * turn budget is spent (the last assistant text is the result: a worker
 * that ran out of turns produces no vg-packet-result block and the server
 * escalates it, exactly as with a claude worker).
 */

import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { FILE_TOOL_NAMES, callFileTool, fileToolsFor } from "./file_tools.mjs";

export const MCP_TOOL_PREFIX = "mcp__vibegraph__";

const CLAUDE_VALUED = [
  "--mcp-config", "--max-turns", "--output-format", "--input-format", "--disallowedTools",
  "--allowedTools", "--model", "--effort", "--resume", "--append-system-prompt", "--system-prompt",
];

export function parseArgv(argv, extraValued = []) {
  const valued = new Set([...CLAUDE_VALUED, ...extraValued]);
  const out = { flags: {}, positionals: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { out.positionals.push(...argv.slice(i + 1)); break; }
    if (valued.has(a)) { out.flags[a] = argv[i + 1] ?? ""; i++; continue; }
    if (a.startsWith("-")) { out.flags[a] = true; continue; }
    out.positionals.push(a);
  }
  return out;
}

// ── MCP tools (optional: an empty mcpServers record means none) ────────
async function connectMcp(flags, name, allow) {
  let cfg = null;
  try { cfg = flags["--mcp-config"] ? JSON.parse(String(flags["--mcp-config"])) : null; } catch { cfg = null; }
  const servers = cfg?.mcpServers ? Object.values(cfg.mcpServers) : [];
  const url = servers.find((s) => s && typeof s.url === "string")?.url;
  if (!url) return { mcp: null, tools: [] };
  const mcp = new Client({ name: name.replace(/_/g, "-"), version: "0.1.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(url)));
  const listed = await mcp.listTools();
  const tools = (listed.tools ?? []).filter((t) => !allow.length || allow.includes(t.name)).map((t) => ({
    name: MCP_TOOL_PREFIX + t.name,
    description: (t.description ?? "").slice(0, 1024),
    parameters: t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : { type: "object", properties: {} },
  }));
  return { mcp, tools };
}

async function callTool(mcp, name, args, files = []) {
  // a read-only file tool this run was allowed (file_tools.mjs); never one it was not
  if (FILE_TOOL_NAMES.includes(name)) {
    return files.includes(name) ? callFileTool(name, args) : { text: `${name} is not available in this session`, isError: true };
  }
  const bare = name.startsWith(MCP_TOOL_PREFIX) ? name.slice(MCP_TOOL_PREFIX.length) : name;
  if (!mcp) return { text: `no MCP tools are available in this session (requested ${bare})`, isError: true };
  try {
    const r = await mcp.callTool({ name: bare, arguments: args && typeof args === "object" ? args : {} });
    const text = (r.content ?? []).map((c) => (c.type === "text" ? c.text : `[${c.type}]`)).join("\n");
    return { text: text || "(empty result)", isError: r.isError === true };
  } catch (e) {
    return { text: `tool ${bare} failed: ${e?.message ?? e}`, isError: true };
  }
}

// ── pseudo tool calls ─────────────────────────────────────────────────
// Small models often WRITE a tool call as a JSON block in their text
// ({"name": …, "arguments": {…}}, usually fenced) instead of using the
// tool-call channel, then continue as if it had run: the first
// local-worker drill escalated on exactly that (a confident self-report,
// zero bytes changed). When a turn carries no structured calls, scan the
// text for that shape, execute every block that names a known tool, and
// keep the loop going so the model sees the real results.
// A code payload written inline ("source": "def f():\n    \"\"\"doc\"\"\"…")
// usually carries UNESCAPED quotes (the docstring), so JSON.parse fails
// on the one block that matters. Repair that shape: take the `source`
// string as everything up to the last quote that only closing braces
// follow, escape its bare quotes, and parse again. Nothing else is
// repaired; anything still unparseable is ignored (not a call).
function parseLenient(c) {
  const t = c.trim();
  try { return JSON.parse(t); } catch { /* repair below */ }
  // The offending value is almost always the LAST string in the block (a
  // code payload); try each string key from the last one backwards.
  const keys = [...t.matchAll(/"[A-Za-z_][A-Za-z0-9_]*"\s*:\s*"/g)].reverse();
  for (const k of keys) {
    const head = t.slice(0, k.index + k[0].length);
    const rest = t.slice(k.index + k[0].length);
    for (let idx = rest.lastIndexOf('"'); idx > 0; idx = rest.lastIndexOf('"', idx - 1)) {
      if (!/^[\s}\],]*$/.test(rest.slice(idx + 1))) continue;
      const raw = rest.slice(0, idx);
      const fixed = raw.replace(/\\"/g, "\u0001").replace(/"/g, '\\"').replace(/\u0001/g, '\\"');
      try { return JSON.parse(head + fixed + rest.slice(idx)); } catch { /* try an earlier quote */ }
    }
  }
  return null;
}

function pseudoToolCalls(text, tools) {
  if (typeof text !== "string" || !text.includes('"arguments"')) return [];
  const known = new Set(tools.map((t) => t.name));
  const candidates = [];
  for (const m of text.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)) candidates.push(m[1]);
  if (!candidates.length) candidates.push(text);
  const calls = [];
  for (const c of candidates) {
    const j = parseLenient(c);
    if (j === null || typeof j !== "object") continue;
    for (const item of Array.isArray(j) ? j : [j]) {
      const name = item?.name ?? item?.function?.name ?? item?.tool;
      const args = item?.arguments ?? item?.function?.arguments ?? item?.parameters;
      if (typeof name !== "string" || !args || typeof args !== "object") continue;
      const full = name.startsWith(MCP_TOOL_PREFIX) || known.has(name) ? name : MCP_TOOL_PREFIX + name;
      if (known.has(full)) calls.push({ name: full, args });
    }
  }
  return calls;
}

const BUDGET_SPENT = "TURN BUDGET SPENT. Do not call any more tools. Finish NOW with the required fenced result block, reporting only what the tool results above show you actually did.";
const PSEUDO_RAN = "The FIRST tool call you wrote as JSON was EXECUTED; its result is above. Nothing else has happened yet — read the result, then write the NEXT tool call you need (one per message, with real values, never placeholders), and only after the last result finish with the required fenced result block.";

/**
 * Run one shim process to its exit.
 *
 * `open({ flags, fail })` reads the shim's own flags and environment and
 * returns `{ model, session, wire, allow?, trace? }`: `session` prefixes the
 * session id, `allow` is a list of bare tool names to offer (empty = all),
 * `trace` turns on one stderr line per turn / tool call.
 */
export async function runShim({ name, valued = [], open }) {
  const fail = (message, code = 1) => {
    process.stderr.write(`${name}: ${message}\n`);
    process.exit(code);
  };
  try {
    const { flags, positionals } = parseArgv(process.argv.slice(2), valued);
    const { model, session, wire, allow = [], trace: tracing = false } = open({ flags, fail });
    const maxTurns = Math.max(1, Number(flags["--max-turns"] ?? 25) || 25);
    // A long prompt is not an argument: every caller sends one past its
    // size limit on stdin, as `claude -p` reads it (reasoning_tools.ts
    // promptArgs / promptStdin; one argument is capped at 128 KB on Linux).
    let prompt = positionals.length ? positionals[positionals.length - 1] : "";
    if (!prompt && !process.stdin.isTTY) { try { prompt = readFileSync(0, "utf-8"); } catch { prompt = ""; } }
    if (!prompt.trim()) fail("no prompt (the last positional, or stdin when there is none)");
    const trace = tracing ? (line) => process.stderr.write(`[${name}] ${line}\n`) : () => {};

    let mcp = null;
    let tools = [];
    try { ({ mcp, tools } = await connectMcp(flags, name, allow)); } catch (e) { fail(`could not connect to the MCP server: ${e?.message ?? e}`); }
    const fileTools = fileToolsFor(flags);
    const files = fileTools.map((t) => t.name);
    tools = [...tools, ...fileTools];

    wire.user(prompt);
    let final = "";
    let turns = 0;
    try {
      while (turns < maxTurns) {
        turns++;
        const lastTurn = turns === maxTurns;
        // The last turn is for the REPORT, not for more tools: a small
        // model that keeps re-reading would otherwise spend the budget
        // with its edit on disk and no result block, which the server
        // escalates as a broken output contract. Say so, once.
        if (lastTurn && maxTurns > 1) wire.user(BUDGET_SPENT);
        const reply = await wire.send(tools, { final: lastTurn });
        const text = typeof reply.text === "string" ? reply.text : "";
        let calls = lastTurn ? [] : (Array.isArray(reply.calls) ? reply.calls : []);
        let pseudo = false;
        if (!lastTurn && !calls.length && tools.length) {
          // ONE text-written call per turn: a small model that writes "read
          // it, then rewrite it" in one breath has not seen the source yet;
          // executing the rewrite would splice its placeholder. Give it the
          // first result and let it write the next call with that in hand.
          calls = pseudoToolCalls(text, tools).slice(0, 1);
          pseudo = calls.length > 0;
        }
        if (text.trim() && (!pseudo || lastTurn)) final = text;
        trace(`turn ${turns}: ${calls.length} tool call(s)${pseudo ? " (written as text — executed)" : ""}; text ${JSON.stringify(text.slice(0, 120))}`);
        if (!calls.length) break;
        for (const call of calls) {
          let args = call.args ?? {};
          if (typeof args === "string") { try { args = JSON.parse(args); } catch { args = {}; } }
          const r = await callTool(mcp, call.name ?? "", args, files);
          trace(`  ${call.name}(${JSON.stringify(args).slice(0, 160)}) → ${r.isError ? "ERROR " : ""}${r.text.slice(0, 160).replace(/\n/g, " ")}`);
          wire.result(call, (r.isError ? "ERROR: " : "") + r.text);
        }
        if (pseudo) wire.user(PSEUDO_RAN);
      }
    } catch (e) {
      try { await mcp?.close(); } catch { /* closing */ }
      fail(`model error: ${e?.message ?? e}`);
    }
    try { await mcp?.close(); } catch { /* closing */ }
    if (turns >= maxTurns && !final) final = `[turn budget of ${maxTurns} exhausted without a final answer]`;
    const usage = wire.usage?.();
    process.stdout.write(JSON.stringify({
      result: final, is_error: false, session_id: `${session}-${process.pid}`, model, turns,
      ...(usage ? { usage } : {}),
    }));
  } catch (e) {
    fail(e?.message ?? String(e));
  }
}
