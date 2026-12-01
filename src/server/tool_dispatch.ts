// DISPATCH WITH A KNOWN SHAPE (2026-10-23, from a field review: the only
// "a thread calls an MCP tool" hop on a real codebase was a unit test naming
// one tool literally; the chat, where the model picks the tool, the presets
// (`name: stage.tool` from config) and the batch runs were all unlinked as
// "runtime dispatch").
//
// A `callTool` whose name is not a literal is still dispatch over a KNOWN set:
//   - config   the name is a property of a config object (`stage.tool`): the
//              literal values that property takes in the project's literal
//              tables (rows / records, literal_table.mjs) that name a
//              registered tool;
//   - model    the name is a model's choice (`toolCall.function.name`,
//              `block.name` …): every tool registered on the server the client
//              connects to, "the model may call any of these", which is the
//              true capability and what a reviewer needs;
//   - computed any other name: the same set, said as computed.
// The server is the one the client's stdio transport starts (its `args` name
// a script; built output is matched to its source by shared tail), its import
// closure holding the registrations. Unresolved, the project's only MCP server
// is named as such; with several, every one, and the note says so.

import type { ImportEdge } from "./import_graph.ts";
import type { CrossingRecord } from "../shared/protocol.ts";

interface Node { id: string; type: string; line?: number; funcName?: string; callTarget?: string; args?: string[]; preview?: string; table?: { shape?: string; rows?: Array<{ fields?: Record<string, unknown>; value?: unknown }> } }
interface ToolEntry { id: string; file?: string; framework?: string | null; metadata?: { tool?: unknown } | null }

/** The crossing for a non-literal `callTool`, or null when nothing it may reach is known. */
export function dispatchCrossing(
  files: Record<string, { nodes?: Node[] }>, ep: string, file: string, node: Node, callee: string,
  toolEntries: readonly ToolEntry[], edges: readonly ImportEdge[],
): CrossingRecord | null {
  const d = dispatchFor(files, file, node, toolEntries, edges);
  if (!d) return null;
  return {
    kind: "tool", entryPointId: ep, file, nodeId: node.id, ...(typeof node.line === "number" ? { line: node.line } : {}), callee,
    path: d.how === "config" ? d.tools.map((t) => String(t.metadata?.tool)).join("|") : "*", method: null,
    targets: d.tools.map((e) => ({ entryPointId: e.id, route: String(e.metadata?.tool), method: "tool", ...(e.framework ? { framework: e.framework } : {}) })),
    confidence: "path", dispatch: d.how, note: d.notes.join("; "),
  };
}
export interface Dispatch { how: "config" | "model" | "computed"; tools: ToolEntry[]; notes: string[] }

const MODEL_NAME = /(tool_?calls?|toolUse|tool_use|function_?call|toolCall|block|part|content)\b[^)]*?\.name\b|\.function\.name\b/i;

/** The expression a callTool takes its name from: `name: X` in its object, or its first argument. */
export function nameExpr(args: readonly string[] | undefined): string | null {
  const a0 = args?.[0];
  if (typeof a0 !== "string") return null;
  const m = /\bname\s*:\s*([^,}]+)/.exec(a0);
  return (m ? m[1] : a0).trim() || null;
}

/** Built output to its source: `build/index.js` → `src/index.ts`, by shared tail. */
export function sourceOf(path: string, fileKeys: readonly string[]): string | null {
  const clean = path.replace(/^\.\/+/, "").replace(/\\/g, "/");
  const stems = [clean, clean.replace(/(^|\/)(build|dist|out|lib)\//, "$1src/")].map((p) => p.replace(/\.(m?js|cjs)$/, ""));
  for (const stem of stems) {
    const hit = fileKeys.find((f) => { const s = f.replace(/\.(tsx?|mts|cts|m?js|cjs|py)$/, ""); return s === stem || s.endsWith(`/${stem}`) || stem.endsWith(`/${s}`); });
    if (hit) return hit;
  }
  return null;
}

/** Files reachable from `file` by imports (the file itself included). */
function closure(file: string, edges: readonly ImportEdge[]): Set<string> {
  const seen = new Set([file]);
  const work = [file];
  while (work.length) {
    const f = work.pop()!;
    for (const e of edges) if (e.from === f && e.to && !seen.has(e.to)) { seen.add(e.to); work.push(e.to); }
  }
  return seen;
}

/** The literal values a property takes in the project's literal tables. */
export function propertyValues(files: Record<string, { nodes?: Node[] }>, prop: string): Set<string> {
  const out = new Set<string>();
  const visit = (v: unknown) => {
    if (typeof v === "string") return;
    if (Array.isArray(v)) { for (const x of v) visit(x); return; }
    if (v && typeof v === "object" && "fields" in (v as object)) visitFields((v as { fields: Record<string, unknown> }).fields);
  };
  const visitFields = (fields: Record<string, unknown> | undefined) => {
    for (const [k, v] of Object.entries(fields ?? {})) { if (k === prop && typeof v === "string") out.add(v); else visit(v); }
  };
  for (const ir of Object.values(files)) for (const n of ir.nodes ?? []) for (const r of n.table?.rows ?? []) { visitFields(r.fields); visit(r.value); }
  return out;
}

/** The tools a non-literal `callTool` at `node` (in `file`) can reach. */
export function dispatchFor(
  files: Record<string, { nodes?: Node[] }>, file: string, node: Node, toolEntries: readonly ToolEntry[], edges: readonly ImportEdge[],
): Dispatch | null {
  const expr = nameExpr(node.args);
  if (!expr || /^["'`]/.test(expr)) return null;
  const registered = new Set(toolEntries.map((e) => String(e.metadata?.tool)));
  // a property of a config object
  const prop = /\.([A-Za-z_$][\w$]*)$/.exec(expr)?.[1];
  if (prop && !MODEL_NAME.test(expr)) {
    const names = [...propertyValues(files, prop)].filter((n) => registered.has(n));
    if (names.length) {
      return { how: "config", tools: toolEntries.filter((e) => names.includes(String(e.metadata?.tool))), notes: [`the name is the \`${prop}\` of a config entry: the literal values that property takes in this project's tables (${names.join(", ")}); a value built at runtime is not seen`] };
    }
  }
  // the server the client's transport starts
  const notes: string[] = [];
  const fileKeys = Object.keys(files);
  const scripts = (files[file]?.nodes ?? []).filter((x) => /^(new\s+)?StdioClientTransport$/.test((x.funcName ?? x.callTarget ?? "").trim()))
    .flatMap((x) => [...(/\bargs\s*:\s*\[([^\]]*)\]/.exec((x.args ?? []).join(" ")) ?? ["", ""])[1].matchAll(/["'`]([^"'`]+\.(?:m?js|cjs|ts|py))["'`]/g)].map((m) => m[1]));
  const servers = [...new Set(scripts.map((s) => sourceOf(s, fileKeys)).filter((s): s is string => !!s))];
  let tools: ToolEntry[] = [];
  if (servers.length) {
    const reach = new Set(servers.flatMap((s) => [...closure(s, edges)]));
    tools = toolEntries.filter((e) => e.file && reach.has(e.file));
    notes.push(`the client's stdio transport starts ${servers.join(", ")}: every tool registered there or in what it imports`);
  }
  if (!tools.length) {
    const byServer = new Set(toolEntries.map((e) => e.file));
    tools = [...toolEntries];
    notes.push(byServer.size === 1 ? "the server this client connects to is not resolved; this project has one MCP server, so its tools" : `the server this client connects to is not resolved: every tool registered in this project (${byServer.size} server files)`);
  }
  if (!tools.length) return null;
  const how = MODEL_NAME.test(expr) ? "model" : "computed";
  notes.unshift(how === "model" ? `the model chooses the tool (\`${expr.slice(0, 60)}\`): it may call any of these` : `the name is computed (\`${expr.slice(0, 60)}\`): any of these`);
  return { how, tools, notes };
}
