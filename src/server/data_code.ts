// THE CODE AND THE DATA, JOINED (2026-10-30, a field review's §8 D, and the
// two parts of §8 B that need the code). The parser supplies the facts (file
// effects with their call text, key paths on names: scripts/key_paths.py,
// scripts/frontends/jsts/key_paths.mjs); this joins them to the data map:
//
//   uses       each file read or write whose path (code_paths.ts) matches a
//              collection or a registry: which function reads or writes it
//   fields     a name bound by such a read (`rec = json.loads(path.read_text())`,
//              `self.doc = …` for the whole class), and the key paths the
//              function reads or writes on it; a key written on a name the
//              function then writes to a collection is a field it writes
//   lineage    a thread that reads A and writes B: A → B
//   validators a call to `validate` / `iter_errors` / `is_valid` / `compile`
//              naming a schema file, and the data that function (or its
//              class) read: a schema binding by a statement in the code
//   shapes     models declared in code: pydantic, dataclass, TypedDict,
//              TypeScript interfaces, zod objects (matched by key overlap)
//
// Said, not decided: a path the code builds beyond what code_paths.ts follows
// is counted as not placed; a value passed to another function is not
// followed (its key paths there are that function's own).

import type { DataMap } from "./data_map.ts";
import type { DeclaredShape } from "./data_schema.ts";
import { matchesGlob, pathCtx, segmentsOf, type PathCtx, type PathNode } from "./code_paths.ts";
import { callsInText } from "./dataflow_text.ts";
import { PATH_CHECK } from "./py_file_ops.ts";

interface Node extends PathNode { effectKind?: string; effectOp?: string; fsPath?: string; receiverText?: string; bases?: string[]; decorators?: string[]; annotation?: string; members?: string[]; argKeys?: string[][] }
interface Ir { language?: string; nodes?: Node[]; keyAccess?: Array<{ name: string; path: string; op: "read" | "write"; line: number }> }
interface ThreadLike { entryPointId?: string | null; nodes?: Array<{ kind?: string; file?: string | null; irNodeId?: string | null }> }

export interface DataUse { target: string; op: "read" | "write"; file: string; fn: string; line: number }
export interface FieldUse { target: string; path: string; op: "read" | "write"; file: string; fn: string; line: number }
export interface DataCode {
  uses: DataUse[]; fields: FieldUse[];
  lineage: Array<{ from: string; to: string; threads: string[] }>;
  validators: Array<{ schema: string; target: string; file: string; line: number; how: "argument" | "same function" | "same class" }>;
  /** file reads and writes whose path matched no collection or registry */
  unplaced: number;
  /** whose path could be any of several (a run-time name where they differ): placed on none */
  possible: number;
  /** validator calls naming several schemas or several data targets: bound to none */
  ambiguousValidators: number;
  /** the names a read binds to a target: a function's local, or a class's `self.<attr>` with the class's public methods */
  holders: Array<{ target: string; file: string; name: string; fn?: string; cls?: string; methods?: string[] }>;
  /** per target, the threads whose walked functions read or write it */
  threads: Record<string, { read: string[]; write: string[] }>;
  limits: string[];
}

const VALIDATE = /(?:^|\.)(?:validate|iter_errors|is_valid|validate_json|compile)$/;
const READ_JS = /(?:^|\.)(?:readFileSync|readFile)$/, WRITE_JS = /(?:^|\.)(?:writeFileSync|writeFile|appendFileSync|appendFile)$/;
const PATH_METHOD = /\.(?:read_text|write_text|read_bytes|write_bytes)$/;

/** Shapes declared in code: a model's field names. */
export function codeShapes(files: Record<string, Ir>): DeclaredShape[] {
  const out: DeclaredShape[] = [];
  for (const [file, ir] of Object.entries(files)) {
    const nodes = ir.nodes ?? [];
    for (const n of nodes) {
      let kind: DeclaredShape["kind"] | null = null, keys: string[] = [];
      if (n.type === "class_def") {
        const bases = (n.bases ?? []).map((b) => b.split(".").pop());
        const decos = (n.decorators ?? []).map((d) => d.replace(/\(.*$/, "").split(".").pop());
        kind = bases.includes("BaseModel") ? "pydantic" : bases.includes("TypedDict") ? "typeddict" : decos.some((d) => d === "dataclass" || d === "define" || d === "s") ? "dataclass" : null;
        if (kind) keys = nodes.filter((x) => x.parentId === n.id && x.type === "assignment" && typeof x.name === "string" && /^\w+$/.test(x.name) && (kind === "pydantic" || x.annotation)).map((x) => x.name!);
      } else if (n.type === "interface_def" && n.members?.length) { kind = "interface"; keys = n.members; }
      else if (n.type === "assignment" && /(?:^|\.)z\.object$/.test(n.callTarget ?? "") && n.argKeys?.[0]?.length) { kind = "zod"; keys = n.argKeys[0]; }
      if (kind && keys.length >= 2) out.push({ name: n.name ?? "?", kind, file, line: n.line, keys: [...new Set(keys)] });
    }
  }
  return out;
}

export function joinCode(dm: Pick<DataMap, "collections" | "registries" | "schemaFiles">, files: Record<string, Ir>, threads: ThreadLike[] = []): DataCode {
  const targets = [...new Set([...dm.collections.map((c) => c.glob), ...dm.registries.map((r) => r.file)])];
  const ctx: PathCtx = pathCtx(files as Record<string, { nodes?: PathNode[] }>);
  const uses: DataUse[] = [], fields: FieldUse[] = [], validators: DataCode["validators"] = [];
  const usesByFn = new Map<string, DataUse[]>(); // `${file}\0${fnId}`
  let ambiguousValidators = 0;
  const holders: DataCode["holders"] = [];
  let unplaced = 0, possible = 0;
  // each alternative must name ONE target: `data/{name}.json` with `name`
  // unknown matches every registry under data/ and places on none (a loop over
  // a literal tuple is several alternatives, each placed)
  const placed = (file: string, node: Node, text: string): string[] => {
    const alts = segmentsOf(ctx, file, node, text);
    const out = new Set<string>();
    let wide = false;
    for (const a of alts) { const hit = targets.filter((t) => matchesGlob(a, t)); if (hit.length === 1) out.add(hit[0]); else if (hit.length > 1) wide = true; }
    if (!out.size && wide) possible++;
    return [...out];
  };
  for (const [file, ir] of Object.entries(files)) {
    if (ir.language && ir.language !== "python" && ir.language !== "jsts") continue;
    const nodes = ir.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const up = (n: Node, type: string) => { for (let p = n.parentId ? byId.get(n.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) if (p.type === type) return p; return null; };
    const fnAtLine = (line: number) => nodes.filter((x) => x.type === "function_def" && (x.line ?? 0) <= line && line <= (x.endLine ?? x.line ?? 0)).sort((a, b) => (b.line ?? 0) - (a.line ?? 0))[0] ?? null;
    const bindings = new Map<string, string[]>(); // `${scopeId}\0${name}` → targets
    // file reads and writes, placed
    for (const n of nodes) {
      const callee = n.funcName ?? n.callTarget ?? "";
      let op: "read" | "write" | null = null, text: string | null = null;
      // 2026-11-03: a check or a listing (`exists`, `glob`) looks at the
      // filesystem and reads no record (py_file_ops.ts PATH_CHECK)
      if (n.effectKind === "fs" && PATH_CHECK.test(callee)) continue;
      if (n.effectKind === "fs" && (n.effectOp === "read" || n.effectOp === "write" || n.effectOp === "delete")) {
        op = n.effectOp === "read" ? "read" : "write";
        // the receiver's own text when the parser kept it (`Path(…).read_text` is spelled `Path().read_text`)
        const recv = n.receiverText ?? (callee.includes(".") && !callee.startsWith("?") ? callee.slice(0, callee.lastIndexOf(".")) : null);
        // 2026-11-03: a method only a path has is on the path, whatever its
        // name (a loop variable `path` read as Node's `path` module before)
        text = /(?:^|\.)open$/.test(callee) || READ_JS.test(callee) || WRITE_JS.test(callee) ? n.args?.[0] ?? null
          : PATH_METHOD.test(callee) && recv ? recv
          : recv && !/^(?:os|fs|path|shutil|json|io)$/.test(recv) ? recv : n.args?.[0] ?? null;
        if (!text && n.fsPath) text = `f"${n.fsPath}"`;
      } else if (READ_JS.test(callee) || WRITE_JS.test(callee)) { op = READ_JS.test(callee) ? "read" : "write"; text = n.args?.[0] ?? null; }
      // a method only a path has, whatever the parser could prove of the receiver's
      // type, and the builtin open(): a file use for this join (never an effect claim)
      else if (PATH_METHOD.test(callee)) { op = /write/.test(callee) ? "write" : "read"; text = n.receiverText ?? (callee.startsWith("?") ? null : callee.slice(0, callee.lastIndexOf("."))); }
      else if (callee === "open" && n.args?.[0]) { op = /^["'][^"']*[wax]/.test((n.args[1] ?? "").trim()) ? "write" : "read"; text = n.args[0]; }
      if (!op || !text) continue;
      const fn = up(n, "function_def");
      const before = possible;
      const hit = placed(file, n, text);
      if (!hit.length) { if (possible === before) unplaced++; continue; }
      for (const target of hit) {
        const u: DataUse = { target, op, file, fn: fn?.name ?? "(module)", line: n.line ?? 0 };
        uses.push(u);
        const k = `${file}\0${fn?.id ?? "module"}`;
        usesByFn.set(k, [...(usesByFn.get(k) ?? []), u]);
      }
      // the name a read binds: `rec = json.loads(path.read_text())`, `self.doc = …`
      if (op === "read") {
        let a: Node | undefined = n;
        while (a && a.type !== "assignment" && a.parentId) a = byId.get(a.parentId);
        // a read in a conditional arm is parented to the function: the assignment on its line holds it
        if (a?.type !== "assignment") a = nodes.find((x) => x.type === "assignment" && x.name && x.line !== undefined && x.line <= (n.line ?? 0) && (n.line ?? 0) <= (x.endLine ?? x.line) && up(x, "function_def")?.id === fn?.id);
        if (a?.type === "assignment" && a.name) {
          const scope = a.name.startsWith("self.") ? up(a, "class_def")?.id ?? "module" : fn?.id ?? "module";
          const k = `${scope}\0${a.name}`;
          bindings.set(k, [...new Set([...(bindings.get(k) ?? []), ...hit])]);
        }
      }
    }
    // who holds what a read bound
    for (const [k, hit] of bindings) {
      const [scope, name] = k.split("\0");
      const owner = byId.get(scope);
      for (const target of hit) {
        if (owner?.type === "class_def") holders.push({ target, file, name, cls: owner.name, methods: nodes.filter((x) => x.type === "function_def" && x.parentId === owner.id && x.name && !x.name.startsWith("_")).map((x) => x.name!) });
        else holders.push({ target, file, name, fn: owner?.name ?? "(module)" });
      }
    }
    // key paths on bound names
    for (const k of ir.keyAccess ?? []) {
      const fn = fnAtLine(k.line);
      const scope = k.name.startsWith("self.") ? (fn ? up(fn, "class_def")?.id : null) ?? "module" : fn?.id ?? "module";
      let hit = bindings.get(`${scope}\0${k.name}`) ?? [];
      // a key written on a name the function writes to a collection: that collection's field
      if (!hit.length && k.op === "write") {
        const writes = (usesByFn.get(`${file}\0${fn?.id ?? "module"}`) ?? []).filter((u) => u.op === "write");
        const named = writes.filter((u) => nodes.some((x) => x.line === u.line && (x.args ?? []).some((t) => new RegExp(`\\b${k.name.replace(/[.$]/g, "\\$&")}\\b`).test(t))));
        hit = [...new Set(named.map((u) => u.target))];
      }
      for (const target of hit) fields.push({ target, path: k.path, op: k.op, file, fn: fn?.name ?? "(module)", line: k.line });
    }
    // validators naming a schema file
    for (const n of nodes) {
      const callee = n.funcName ?? n.callTarget ?? "";
      if (!VALIDATE.test(callee)) continue;
      // a returned call keeps its text, not its arguments
      const last = callee.split(".").pop()!;
      const args = n.args?.length ? n.args : callsInText(n.value ?? n.preview ?? "").find((x) => x.callee.split(".").pop() === last)?.args ?? [];
      if (!args.length) continue;
      const schemas = args.flatMap((t) => { const alts = segmentsOf(ctx, file, n, t); return dm.schemaFiles.filter((s) => alts.some((a) => matchesGlob(a, s))); });
      if (!schemas.length) continue;
      const fn = up(n, "function_def");
      let how: DataCode["validators"][number]["how"] = "argument";
      let data = args.flatMap((t) => { const nm = t.trim(); const scope = nm.startsWith("self.") ? (fn ? up(fn, "class_def")?.id : null) ?? "module" : fn?.id ?? "module"; return bindings.get(`${scope}\0${nm}`) ?? []; });
      if (!data.length) { how = "same function"; data = (usesByFn.get(`${file}\0${fn?.id ?? "module"}`) ?? []).filter((u) => u.op === "read").map((u) => u.target); }
      if (!data.length && fn) {
        const cls = up(fn, "class_def");
        if (cls) { how = "same class"; data = [...usesByFn.entries()].filter(([k]) => k.startsWith(`${file}\0${cls.id}/`)).flatMap(([, us]) => us.filter((u) => u.op === "read").map((u) => u.target)); }
      }
      // one schema and one data target, or no binding: a loop that validates each
      // kind against its own schema names several of each and pairs none
      const one = new Set(schemas), two = new Set(data);
      if (one.size === 1 && two.size === 1) validators.push({ schema: [...one][0], target: [...two][0], file, line: n.line ?? 0, how });
      else if (one.size && two.size) ambiguousValidators++;
    }
  }
  // lineage: what a thread reads, then writes
  const lineage = new Map<string, Set<string>>();
  const byTarget: DataCode["threads"] = {};
  const fnUses = (file: string, id: string) => usesByFn.get(`${file}\0${id}`) ?? [];
  for (const t of threads) {
    const mine = (t.nodes ?? []).filter((n) => (n.kind === "seed" || n.kind === "step") && n.file && n.irNodeId).flatMap((n) => fnUses(n.file!, n.irNodeId!));
    const reads = new Set(mine.filter((u) => u.op === "read").map((u) => u.target)), writes = new Set(mine.filter((u) => u.op === "write").map((u) => u.target));
    for (const r of reads) for (const w of writes) if (r !== w) { const k = `${r}\0${w}`; lineage.set(k, (lineage.get(k) ?? new Set()).add(t.entryPointId ?? "?")); }
    const ep = t.entryPointId ?? "?";
    for (const r of reads) (byTarget[r] ??= { read: [], write: [] }).read.push(ep);
    for (const w of writes) (byTarget[w] ??= { read: [], write: [] }).write.push(ep);
  }
  return {
    uses, fields: dedupe(fields), validators,
    lineage: [...lineage].map(([k, th]) => ({ from: k.split("\0")[0], to: k.split("\0")[1], threads: [...th].sort() })).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
    unplaced, possible, ambiguousValidators, holders, threads: byTarget,
    limits: ["a path the code builds beyond literals, joins, f-strings, globs, its bindings and loops over literal tuples is not placed", "a value passed to another function is not followed: its key paths there are that function's own"],
  };
}

function dedupe(fields: FieldUse[]): FieldUse[] {
  const seen = new Set<string>();
  return fields.filter((f) => { const k = `${f.target}|${f.path}|${f.op}|${f.file}|${f.line}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Per target: who reads and writes it, and its fields' readers and writers, for the page. */
export function codeLines(code: DataCode, target: string): string[] {
  const at = (u: { fn: string; file: string; line: number }) => `${u.fn} (\`${u.file}:${u.line}\`)`;
  const L: string[] = [];
  const uses = code.uses.filter((u) => u.target === target);
  const list = (xs: string[]) => `${[...new Set(xs)].slice(0, 6).join(", ")}${new Set(xs).size > 6 ? ` +${new Set(xs).size - 6}` : ""}`;
  const reads = uses.filter((u) => u.op === "read"), writes = uses.filter((u) => u.op === "write");
  if (reads.length) L.push(`read by: ${list(reads.map(at))}`);
  if (writes.length) L.push(`written by: ${list(writes.map(at))}`);
  const fs = code.fields.filter((f) => f.target === target);
  const paths = [...new Set(fs.map((f) => f.path))].sort();
  for (const p of paths.slice(0, 20)) {
    const r = fs.filter((f) => f.path === p && f.op === "read"), w = fs.filter((f) => f.path === p && f.op === "write");
    L.push(`- field \`${p}\`${r.length ? `: read in ${list(r.map((f) => f.fn))}` : ""}${w.length ? `${r.length ? ";" : ":"} written in ${list(w.map((f) => f.fn))}` : ""}`);
  }
  if (paths.length > 20) L.push(`- +${paths.length - 20} more fields used in code`);
  return L;
}
