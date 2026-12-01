// THE HELPER THAT BUILDS A COMMAND (2026-11-02, M-BROKER.5). A broker site
// whose name the call does not show (arch_brokers.ts `handedArg`) is often a
// constant script path handed to ONE project helper that builds the command
// the service receives (a real project: 40 of 44 such sites went through one
// `buildCommand(target, args)`). Read deterministically, zero tokens:
//
//   1. the call that takes the hop's value: in the hop's file, the innermost
//      call whose arguments name the hop's binding, linked to a project
//      function (a `reference` edge)
//   2. that function's `return`s, each read from the source whole (the IR
//      cuts long values): the command is a returned string, an argv array's
//      first element, or an object's `cmd` / `command`; a literal is a NAME,
//      anything else is said as the expression it is
//   3. the condition each return sits under (its `if` arms), and a return
//      after conditional ones as "otherwise"; an identifier in a condition
//      bound at module level to `process.env.X` names X
//
// One level, never further: a helper that hands the work on is said as its
// expression. Which condition holds where the code runs is not in the code:
// a person's reading (a `hands` claim, claim_store.ts) can say it.

type Node = { id: string; type?: string; parentId?: string | null; name?: string; line?: number; endLine?: number; args?: string[]; callTarget?: string; funcName?: string; value?: string; condition?: string; preview?: string; elseLine?: number };
type Edge = { source: string; target: string; type?: string; kind?: string; targetFile?: string };
export type FileIr = { nodes?: Node[]; edges?: Edge[] } | null | undefined;

export interface HelperOption { name: string | null; expr: string; when: string | null; env: string[]; at: string }
export interface HelperReading { helper: string; at: string; options: HelperOption[] }

const LIT = /^\s*(["'`])([^"'`$]*)\1\s*$/;
const isCall = (n: Node) => n.type === "call" || (n.type === "assignment" && !!n.callTarget);

/** The value at depth 0 after `key:` in an object literal's text. */
function propertyOf(obj: string, keys: string[]): string | null {
  let depth = 0;
  for (let i = 0; i < obj.length; i++) {
    const c = obj[i];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    if (depth !== 1) continue;
    const m = /^[\s,{]*(\w+)\s*:\s*/.exec(obj.slice(i));
    if (!m || !keys.includes(m[1]) || (i > 0 && !/[\s,{]/.test(obj[i]))) continue;
    let j = i + m[0].length, d = 0;
    const start = j;
    for (; j < obj.length; j++) {
      const x = obj[j];
      if ("([{".includes(x)) d++;
      else if (")]}".includes(x)) { if (d === 0) break; d--; }
      else if (x === "," && d === 0) break;
    }
    return obj.slice(start, j).trim();
  }
  return null;
}

/** The command a returned expression hands: its name when a literal;
 *  `shaped` when it has a command's shape at all (a string literal, an argv
 *  array led by one, an object with `cmd` / `command`). */
export function commandOfReturn(expr: string): { name: string | null; expr: string; shaped: boolean } {
  const e = expr.trim().replace(/^return\b\s*/, "").replace(/;\s*$/, "").trim();
  if (LIT.test(e)) return { name: LIT.exec(e)![2], expr: e, shaped: true };
  if (e.startsWith("[")) { const first = /^\[\s*(["'`])([^"'`$]*)\1/.exec(e); return { name: first ? first[2] : null, expr: e, shaped: !!first }; }
  if (e.startsWith("{")) {
    const v = propertyOf(e, ["cmd", "command"]);
    if (v !== null) return { name: LIT.test(v) ? LIT.exec(v)![2] : null, expr: v, shaped: true };
  }
  return { name: null, expr: e, shaped: false };
}

/** The helper that builds a hop's command, read; null when no linked helper takes the hop's value. */
export function helperReading(
  fileIr: (file: string) => FileIr,
  hop: { file: string; nodeId: string; line?: number },
  readLines: (file: string) => string[] | null,
): HelperReading | null {
  const ir = fileIr(hop.file);
  const nodes = ir?.nodes ?? [];
  const at = nodes.find((n) => n.id === hop.nodeId && (hop.line === undefined || n.line === hop.line)) ?? nodes.find((n) => n.id === hop.nodeId);
  if (!at) return null;
  const linked = new Map((ir?.edges ?? []).filter((e) => (e.type ?? e.kind) === "reference" && e.targetFile).map((e) => [e.source, e]));
  // the call that takes the hop's value: the hop's own call, or the calls whose
  // arguments name its binding, innermost first; the first whose helper has a
  // command's shape is the one that builds it (a hook that only keys a cache
  // on the script's name takes the value and builds nothing)
  const candidates: Edge[] = [];
  if (isCall(at) && linked.has(at.id)) candidates.push(linked.get(at.id)!);
  else if (at.type === "assignment" && at.name && /^[A-Za-z_$][\w$]*$/.test(at.name)) {
    // the binding, and one local bound from it (`const args = ["search", REL, term]`)
    const wordOf = (name: string) => new RegExp(`(^|[^\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`);
    const names = [at.name];
    for (const n of nodes) if (n.type === "assignment" && n.name && n.id !== at.id && /^[A-Za-z_$][\w$]*$/.test(n.name) && wordOf(at.name).test(n.preview ?? "")) names.push(n.name);
    const words = names.map(wordOf);
    const hits = nodes.filter((n) => isCall(n) && linked.has(n.id))
      .map((n) => ({ e: linked.get(n.id)!, len: Math.min(...(n.args ?? []).filter((a) => words.some((w) => w.test(a))).map((a) => a.length), Infinity) }))
      .filter((x) => x.len < Infinity).sort((a, b) => a.len - b.len);
    candidates.push(...hits.map((x) => x.e));
  }
  for (const edge of candidates) {
    const r = readHelper(fileIr, edge, readLines);
    if (r) return r;
  }
  return null;
}

/** One helper's returns, when one of them has a command's shape. */
function readHelper(fileIr: (file: string) => FileIr, edge: Edge, readLines: (file: string) => string[] | null): HelperReading | null {
  const file = edge.targetFile!;
  const defNodes = fileIr(file)?.nodes ?? [];
  const def = defNodes.find((n) => n.id === edge.target && n.type === "function_def");
  if (!def) return null;
  const byId = new Map(defNodes.map((n) => [n.id, n]));
  const fnOf = (n: Node) => { let p = n.parentId ? byId.get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined; return p; };
  const lines = readLines(file) ?? [];
  // module-level names bound to an environment variable
  const envOf = new Map<string, string>();
  for (const n of defNodes) {
    if (n.type !== "assignment" || n.parentId || !n.name) continue;
    const m = /process\.env\.([A-Z_][A-Z0-9_]*)|process\.env\[\s*["']([A-Z_][A-Z0-9_]*)["']\s*\]/.exec(n.preview ?? "");
    if (m) envOf.set(n.name, m[1] ?? m[2]);
  }
  const envIn = (text: string) => [...new Set([...text.matchAll(/[A-Za-z_$][\w$]*/g)].map((m) => envOf.get(m[0])).filter((x): x is string => !!x)
    .concat([...text.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)].map((m) => m[1])))];
  const conditionOf = (n: Node): string | null => {
    const parts: string[] = [];
    for (let p = n.parentId ? byId.get(n.parentId) : undefined, child: Node = n; p && p.id !== def.id; child = p, p = p.parentId ? byId.get(p.parentId) : undefined) {
      if (p.type !== "if_stmt" || !p.condition) continue;
      const inElse = p.elseLine !== undefined && (child.line ?? 0) >= p.elseLine;
      parts.unshift(inElse ? `not (${p.condition})` : p.condition);
    }
    return parts.length ? parts.join(" and ") : null;
  };
  const returns = defNodes.filter((n) => n.type === "return_stmt" && fnOf(n)?.id === def.id).sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  const options: HelperOption[] = [];
  const earlier: string[] = [];
  let shaped = false;
  for (const r of returns) {
    const text = r.line && lines.length ? lines.slice(r.line - 1, r.endLine ?? r.line).join("\n").replace(/^[\s\S]*?\breturn\b/, "") : (r.value ?? "");
    const c = commandOfReturn(text);
    shaped ||= c.shaped;
    const own = conditionOf(r);
    const when = own ?? (earlier.length ? `otherwise (none of: ${earlier.join("; ")})` : null);
    if (own) earlier.push(own);
    options.push({ name: c.name, expr: c.expr.replace(/\s+/g, " ").slice(0, 160), when, env: envIn(when ?? ""), at: `${file}:${r.line ?? def.line ?? 0}` });
  }
  if (!options.length || !shaped) return null;
  return { helper: `${file}:${def.name ?? def.id}`, at: `${file}:${def.line ?? 0}`, options };
}
