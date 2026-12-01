// A GATE RECOGNISED BY WHAT IT DOES (2026-10-29, from a field review: eight
// routes called the project's own gate, `const caller = await check(req)` then
// `if (!caller.ok) return …{ status: caller.status }`, and were counted as
// unguarded because the gate's name is in no table; a fresh install saw fewer
// guards than a configured one, the stated rules having filled the gap).
//
// In a handler's body, a call is its gate when the handler refuses on its
// result before it reaches anything privileged:
//   - TESTED: `const x = await C(…)`, then `if (!x)` / `if (!x.ok)` / `if
//     (x.ok === false)` / `if not x` that exits, and the exit refuses with a
//     literal 401 / 403 (or Unauthorized / Forbidden), or returns `x.status` /
//     `x` itself where C's DEFINITION refuses: it spells 401 / 403, or calls a
//     guard the name table knows, or has a tested gate of its own (two deep);
//   - IN A CONDITION: `if (!(await C(…))) return …401…`;
//   - THROUGH A HELPER in the same file the handler returns, or whose result it
//     tests and exits on, when the helper's own body has such a gate.
// A gate after a database, filesystem or subprocess reach in the same body is
// not counted. Said, not decided: the refusal is read from the code's text,
// not proved to run; a gate in another file is followed one call into its
// definition, never further than that definition's own calls.

export interface GateNode {
  id: string; type: string; name?: string; line?: number; endLine?: number; parentId?: string | null;
  funcName?: string; callTarget?: string; args?: string[]; preview?: string; value?: string;
  condition?: string; exits?: string; effectKind?: string;
}
export interface GateFile { language?: string; nodes?: GateNode[] }
export interface Gate { callee: string; line: number; how: string; definedAt?: string; via?: string }
export type DefinitionOf = (file: string, name: string) => { file: string; fn: GateNode; nodes: GateNode[] } | null;

const REFUSAL = /(?<![\w.])40[13](?![\w.])|\bUnauthori[sz]ed\b|\bForbidden\b|\bPermissionDenied\b/;
const EXITS = /^(return|throw|raise|abort)/;
const REACH = new Set(["db", "subprocess", "fs"]);

const calleeOf = (n: GateNode) => (n.funcName ?? n.callTarget ?? "").replace(/^await\s+/, "").replace(/\(.*$/s, "");
const lastName = (c: string) => c.split(".").pop() ?? c;
const textOf = (n: GateNode) => [n.callTarget, n.funcName, n.preview, n.value, ...(n.args ?? [])].filter(Boolean).join(" ");
const esc = (s: string) => s.replace(/[$]/g, "\\$");

/** `!x`, `!x.ok`, `x.ok === false`, `not x`, `!x?.ok` */
function negates(cond: string, v: string): boolean {
  const c = cond.trim().replace(/^\((.*)\)$/s, "$1").trim();
  const ve = esc(v);
  return new RegExp(`^(!|not\\s+)\\s*\\(?\\s*${ve}(\\??\\.(ok|valid|success|authori[sz]ed|allowed|authenticated))?\\s*\\)?$`).test(c)
    || new RegExp(`^${ve}(\\??\\.(ok|valid|success|authori[sz]ed|allowed))\\s*===?\\s*false$`).test(c)
    || new RegExp(`^${ve}\\s*(===?\\s*null|==\\s*undefined|is\\s+None)$`).test(c);
}
/** `if (x)` / `if (x instanceof Response)`: the helper's answer is the refusal */
const affirms = (cond: string, v: string) => new RegExp(`^\\(?\\s*${esc(v)}(\\s+instanceof\\s+\\w+)?\\s*\\)?$`).test(cond.trim());

/** The exits under an if: its own exit nodes (return / throw / an abort call). */
function exitsUnder(ifNode: GateNode, body: GateNode[]): GateNode[] {
  return body.filter((n) => n.id.startsWith(`${ifNode.id}/`) && (n.type === "return_stmt" || n.type === "raise_stmt" || n.type === "throw_stmt" || /^(abort|raise_?\w*)$/.test(lastName(calleeOf(n)))));
}

interface Ctx { files: Record<string, GateFile>; defOf: DefinitionOf; isNamedGuard: (callee: string) => boolean }

/** Does a function's definition refuse a caller? (two deep at most) */
function definitionRefuses(def: { file: string; fn: GateNode; nodes: GateNode[] }, ctx: Ctx, depth: number): boolean {
  const body = def.nodes.filter((n) => n.id.startsWith(`${def.fn.id}/`));
  if (body.some((n) => (n.type === "return_stmt" || n.type === "raise_stmt" || n.type === "throw_stmt" || n.type === "call") && REFUSAL.test(textOf(n)))) return true;
  if (body.some((n) => calleeOf(n) && ctx.isNamedGuard(calleeOf(n)))) return true;
  return depth > 0 && !!gateIn(body, def.file, ctx, depth - 1, false);
}

/** The gate in a handler's body, or null. `body`: the handler's own nodes. */
export function gateIn(body: GateNode[], file: string, ctx: Ctx, depth = 1, helpers = true): Gate | null {
  const sorted = [...body].sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  // an if that leaves: it ends in a return / raise, or it calls abort() (Flask)
  const ifs = sorted.filter((n) => n.type === "if_stmt" && n.condition && (EXITS.test(n.exits ?? "") || sorted.some((x) => x.id.startsWith(`${n.id}/`) && lastName(calleeOf(x)) === "abort")));
  const firstReach = sorted.find((n) => n.effectKind && REACH.has(n.effectKind))?.line ?? Infinity;
  const found = (g: Gate) => (g.line < firstReach ? g : null);
  for (const a of sorted) {
    if (a.type !== "assignment" || !a.name || !a.callTarget) continue;
    const callee = calleeOf(a);
    for (const i of ifs.filter((x) => (x.line ?? 0) > (a.line ?? 0)).slice(0, 3)) {
      const exits = exitsUnder(i, sorted);
      if (negates(i.condition!, a.name)) {
        if (exits.some((e) => REFUSAL.test(textOf(e)))) return found({ callee, line: i.line ?? 0, how: "the handler refuses with 401/403 when it fails" });
        const carries = exits.some((e) => new RegExp(`(?<![\\w$])${esc(a.name!)}(\\.(status|response|error))?(?![\\w$])`).test(textOf(e)));
        const def = carries ? ctx.defOf(file, lastName(callee)) : null;
        if (def && definitionRefuses(def, ctx, depth)) return found({ callee, line: i.line ?? 0, how: "the handler returns its answer when it fails, and its definition refuses callers", definedAt: `${def.file}:${def.fn.line ?? "?"}` });
      }
      // a same-file helper that answers with the refusal itself: `if (denied) return denied`
      if (helpers && affirms(i.condition!, a.name) && exits.some((e) => new RegExp(`(?<![\\w$])${esc(a.name!)}(?![\\w$])`).test(textOf(e)))) {
        const via = helperGate(callee, file, ctx, depth);
        if (via) return found({ ...via, line: i.line ?? 0, via: callee });
      }
    }
  }
  for (const i of ifs) {
    const m = /^(?:!|not\s+)\s*\(?\s*(?:await\s+)?([A-Za-z_$][\w$.]*)\s*\(/.exec(i.condition!.trim());
    if (m && exitsUnder(i, sorted).some((e) => REFUSAL.test(textOf(e)))) return found({ callee: m[1], line: i.line ?? 0, how: "the handler refuses with 401/403 when it fails" });
  }
  if (!helpers) return null;
  // the handler hands its whole work to a helper in this file that gates it: `return gated(req, …)`
  for (const r of sorted.filter((n) => n.type === "return_stmt" && n.callTarget)) {
    const via = helperGate(calleeOf(r), file, ctx, depth);
    if (via) return found({ ...via, line: r.line ?? 0, via: calleeOf(r) });
  }
  return null;
}

/** A function in the same file whose own body has a gate. */
function helperGate(name: string, file: string, ctx: Ctx, depth: number): Omit<Gate, "line" | "via"> | null {
  if (name.includes(".")) return null;
  const nodes = ctx.files[file]?.nodes ?? [];
  const fn = nodes.find((n) => n.type === "function_def" && n.name === name && !n.parentId);
  if (!fn) return null;
  const g = gateIn(nodes.filter((n) => n.id.startsWith(`${fn.id}/`)), file, ctx, depth, false);
  return g ? { callee: g.callee, how: g.how, ...(g.definedAt ? { definedAt: g.definedAt } : {}) } : null;
}

/** Where a function a file calls is defined: the file itself, then what its
 *  imports resolve to (the import graph), then a name the project defines once. */
export function definitionIndex(files: Record<string, GateFile>, edges: ReadonlyArray<{ from: string; to: string | null; spec: string }>): DefinitionOf {
  const top = new Map<string, Array<{ file: string; fn: GateNode }>>();
  for (const [file, ir] of Object.entries(files)) {
    for (const n of ir.nodes ?? []) if (n.type === "function_def" && n.name && !n.parentId) top.set(n.name, [...(top.get(n.name) ?? []), { file, fn: n }]);
  }
  const at = (file: string, name: string) => top.get(name)?.find((d) => d.file === file) ?? null;
  return (file, name) => {
    const hit = at(file, name)
      ?? (() => {
        const imports = (files[file]?.nodes ?? []).filter((n) => n.type === "import_from" && ((n as { names?: string[] }).names ?? []).some((x) => x.split(" as ").pop()!.trim() === name));
        for (const imp of imports) {
          const spec = (imp as { module?: string }).module;
          const to = edges.find((e) => e.from === file && e.spec === spec)?.to;
          const orig = ((imp as { names?: string[] }).names ?? []).find((x) => x.split(" as ").pop()!.trim() === name)!.split(" as ")[0].trim();
          const d = to ? at(to, orig) : null;
          if (d) return d;
        }
        return null;
      })()
      ?? ((top.get(name)?.length ?? 0) === 1 ? top.get(name)![0] : null);
    return hit ? { ...hit, nodes: files[hit.file]?.nodes ?? [] } : null;
  };
}

/** One context for a project: the readers (listeners.ts, next_server.ts) share it. */
export function gateContext(files: Record<string, GateFile>, edges: ReadonlyArray<{ from: string; to: string | null; spec: string }>, isNamedGuard: (callee: string) => boolean): Ctx {
  return { files, defOf: definitionIndex(files, edges), isNamedGuard };
}
export type GateContext = Ctx;
