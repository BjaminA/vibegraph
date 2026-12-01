// WHERE UNTRUSTED VALUES ENTER (2026-10-23, split out of dataflow.ts): the
// parameters the caller-trust table (src/shared/caller_trust.ts) says carry a
// caller's input, seeded into the data-flow pass. Three kinds of place:
//   - an ENTRY POINT discovery found, by its kind and framework (a route, an
//     MCP tool, a Worker handler, a click command);
//   - a CALLBACK a call registers (`socket.on("message", (data) => …)`, an
//     inline express handler, `tool({ execute })`), when the file imports the
//     module the row names. The builder records a flattened callback's
//     parameters on the registering call (`callbackParams`), and a
//     function-valued argument property as its own function (`callbackOf`);
//   - a DECORATED Python function (`@mcp.tool()`, `@app.task`).
// A trusted caller (a scheduler's tick) seeds nothing. Destructured and typed
// parameters bind every name they hold (`paramNames`).

import { CALLER_ROWS, callbackRowsFor, decoratorRowFor, entryRow, type CallerRow, type CallerTrust } from "../shared/caller_trust.ts";
import { paramNames, type Lang } from "./dataflow_text.ts";

export interface SourceNode { id: string; type: string; line?: number; name?: string; params?: string[]; funcName?: string; callTarget?: string; args?: string[]; module?: string; names?: string[]; decorators?: string[]; callbackParams?: Array<{ arg: number; params: string[] }>; callbackOf?: { call: string; arg: number; key: string }; mcpTool?: string; toolSchema?: Record<string, string> }
export interface SourceFn { file: string; id: string; name: string; params: string[]; nodes: SourceNode[]; lang: Lang }
/** `guard`: an MCP tool input its schema pins to a pattern (2026-10-28) */
export interface SourceTaint { what: string; file: string; line: number | null; path: string[]; guard: string | null; guardKind?: "condition"; caller: string; trust: CallerTrust }
interface EntryLike { id: string; kind?: string; file?: string; irNodeId?: string; framework?: string | null; metadata?: Record<string, unknown> }

/** Seed every source the table names; returns how many were seeded. */
export function seedCallerSources(
  files: Record<string, { nodes?: SourceNode[] }>,
  fns: ReadonlyMap<string, SourceFn>,
  nodeFn: ReadonlyMap<string, string>,
  entryPoints: readonly EntryLike[],
  seed: (fnKey: string, name: string, t: SourceTaint) => void,
  rows: readonly CallerRow[] = CALLER_ROWS,
): number {
  let n = 0;
  const seedParams = (key: string, fn: SourceFn, row: CallerRow, label: string, params: readonly string[] = fn.params, pinned?: Record<string, string>) => {
    if (row.trust === "trusted") return;
    const own = params.filter((p) => !/^(self|cls)$/.test(p.trim()));
    const take = row.params === "all" ? own : own.slice(0, row.params);
    for (const p of take) {
      for (const name of paramNames(p, fn.lang)) {
        if (row.notInput?.includes(name)) continue;
        // a schema pinning the input is a guard like any `if`: guarded, verify it, never "safe"
        const pin = pinned?.[name];
        seed(key, name, { what: `${row.input} \`${name}\` of ${label}`, file: fn.file, line: null, path: [fn.name], guard: pin ? `the tool's input schema: ${name}: ${pin}`.slice(0, 160) : null, ...(pin ? { guardKind: "condition" as const } : {}), caller: row.caller, trust: row.trust });
        n++;
      }
    }
  };

  // file → tool name → what its schema pins (the builder's toolSchema)
  const schemas = new Map<string, Map<string, Record<string, string>>>();
  for (const [file, ir] of Object.entries(files)) {
    for (const x of ir.nodes ?? []) if (x.mcpTool && x.toolSchema) (schemas.get(file) ?? schemas.set(file, new Map()).get(file)!).set(x.mcpTool, x.toolSchema);
  }
  for (const e of entryPoints) {
    if (!e.file || !e.irNodeId) continue;
    const key = `${e.file}::${e.irNodeId}`;
    const fn = fns.get(key);
    const row = fn ? entryRow(e, rows) : null;
    const pinned = typeof e.metadata?.tool === "string" ? schemas.get(e.file)?.get(e.metadata.tool) : undefined;
    if (fn && row) seedParams(key, fn, row, e.id, fn.params, pinned);
  }

  // Inline callbacks flatten into the scope that registers them, so two
  // registrations in one scope share their parameter names: they are seeded
  // once, labelled with every registration (the first alone was a wrong name).
  const inline = new Map<string, { scope: string; fn: SourceFn; row: CallerRow; regs: string[]; params: string[] }>();
  for (const [file, ir] of Object.entries(files)) {
    const nodes = ir.nodes ?? [];
    const imported = new Set<string>();
    for (const x of nodes) {
      if ((x.type === "import_from" || x.type === "import") && x.module) imported.add(x.module);
      if (x.type === "import") for (const m of x.names ?? []) imported.add(m.split(/\s+as\s+/)[0].trim());
    }
    if (!imported.size && !rows.some((r) => r.on === "callback" && !r.imports.length)) continue;
    const byName = new Map<string, string>();
    for (const x of nodes) if (x.type === "function_def" && x.name && !byName.has(x.name)) byName.set(x.name, `${file}::${x.id}`);
    for (const x of nodes) {
      // a decorated Python function
      if (x.type === "function_def" && x.decorators?.length) {
        const row = decoratorRowFor(x.decorators, imported, rows);
        const fn = fns.get(`${file}::${x.id}`);
        if (row && fn) seedParams(`${file}::${x.id}`, fn, row, `${file}:${x.name}`);
        continue;
      }
      const callee = (x.funcName ?? x.callTarget ?? "").trim();
      if (!callee || x.type === "function_def") continue;
      const matched = callbackRowsFor(callee, x.args?.[0], imported, rows);
      if (!matched.length) continue;
      const first = (x.args?.[0] ?? "").trim();
      const shown = /^(["'`])[^"'`\n]{0,40}\1$/.test(first) ? first : first ? "…" : "";
      const reg = `\`${callee}(${shown})\``;
      const label = `the callback registered by ${reg} (${file}${x.line ? `:${x.line}` : ""})`;
      for (const row of matched) {
        if (row.handler === "argument") {
          // an inline callback flattens into the scope that registers it
          const scope = nodeFn.get(`${file}::${x.id}`);
          const scopeFn = scope ? fns.get(scope) : undefined;
          if (scope && scopeFn && x.callbackParams?.length) {
            const k = `${scope}|${row.id}`;
            const g = inline.get(k) ?? inline.set(k, { scope, fn: scopeFn, row, regs: [], params: [] }).get(k)!;
            g.regs.push(`${reg}${x.line ? ` (line ${x.line})` : ""}`);
            // `params: 1` counts per callback: each one's own first parameter
            for (const cb of x.callbackParams) for (const p of row.params === "all" ? cb.params : cb.params.slice(0, row.params)) if (!g.params.includes(p)) g.params.push(p);
          }
          // a handler passed by name, defined in the same file
          for (const a of x.args ?? []) {
            const key = byName.get(a.trim());
            const fn = key ? fns.get(key) : undefined;
            if (key && fn) seedParams(key, fn, row, label);
          }
        } else {
          for (const f of nodes) {
            if (f.type !== "function_def" || f.callbackOf?.call !== x.id || !row.handler.key.includes(f.callbackOf.key)) continue;
            const fn = fns.get(`${file}::${f.id}`);
            if (fn) seedParams(`${file}::${f.id}`, fn, row, label);
          }
        }
      }
    }
  }
  for (const g of inline.values()) {
    const where = g.fn.file;
    const label = g.regs.length === 1
      ? `the callback registered by ${g.regs[0].replace(/ \(line (\d+)\)$/, ` (${where}:$1)`)}`
      : `the ${g.regs.length} callbacks registered in ${where} by ${g.regs.slice(0, 3).join(", ")}${g.regs.length > 3 ? `, +${g.regs.length - 3} more` : ""} (they share one scope, so which one is not told apart)`;
    seedParams(g.scope, g.fn, { ...g.row, params: "all" }, label, g.params);
  }
  return n;
}
