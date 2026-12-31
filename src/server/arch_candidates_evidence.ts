// THE EVIDENCE a candidate component rests on (RoadmapV2 1B): existing facts,
// brought down from files and threads to SYMBOLS, because one file can hold
// two responsibilities. Nothing is parsed here and nothing is guessed:
//   call          the IR's linked reference edges;
//   import        import_graph.ts, given to the symbol whose own code names the
//                 binding, else to the file's module-level code;
//   shared-write  data_zones.ts: which code writes and which reads a table or
//                 a file family (a table two known-different databases hold is
//                 two stores, store_identity.ts);
//   launch, crossing   crossings.ts, on their own axis: they never join parts.
// Pure: facts in, a graph out. Every edge keeps its file and line.

import type { CrossingIndexRecord } from "../shared/protocol.ts";
import type { ImportEdge } from "./import_graph.ts";
import { sameStore, type StoreHandle } from "./store_identity.ts";
import { isTestFile } from "../shared/path_match.ts";
import type { EvidenceEdge, EvidenceGraph, Unit } from "./arch_candidates_types.ts";

interface IrNode { id: string; type: string; name?: string; line?: number; parentId?: string | null; names?: string[]; [k: string]: unknown }
interface IrEdge { source: string; target: string; type: string; targetFile?: string }
interface IrFile { language?: string; nodes?: IrNode[]; edges?: IrEdge[] }
interface StoreOp { file: string; nodeId: string; line: number; store?: StoreHandle | null }

export interface CandidateFacts {
  files: Record<string, IrFile>;
  entryPoints: ReadonlyArray<{ id: string; kind?: string; file?: string; irNodeId?: string }>;
  imports: ReadonlyArray<ImportEdge>;
  crossings: Pick<CrossingIndexRecord, "all">;
  tables: ReadonlyArray<{ table: string; writers: StoreOp[]; readers: StoreOp[]; migrations?: StoreOp[] }>;
  fileFamilies: ReadonlyArray<{ key: string; writers: StoreOp[]; readers: StoreOp[] }>;
  /** files that only wrap an outside service (stack.ts funnels) */
  wrappers: ReadonlyArray<string>;
  /** files a generator wrote, by their own header */
  generated: ReadonlyArray<string>;
  /** source files no frontend read, with why */
  notCovered: ReadonlyArray<{ id: string; reason: string }>;
  /** pairs of files that changed together, when a caller has the history */
  coChange?: ReadonlyArray<{ a: string; b: string; commits: number }>;
}

const REMAINDER = "module";
const DEFINES = new Set(["function_def", "class_def"]);
const IMPORTS = new Set(["import", "import_from"]);
/** An entry the outside world starts, as against a test or a library function. */
const isOutsideEntry = (kind: string | undefined) => kind !== "test" && kind !== "public_api";
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** One file's units, and which unit each of its nodes belongs to. */
function unitsOfFile(file: string, ir: IrFile, entries: ReadonlyArray<{ id: string; kind?: string; irNodeId?: string }>, follower: Unit["follower"]) {
  const nodes = ir.nodes ?? [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const entryAt = new Map(entries.filter((e) => isOutsideEntry(e.kind)).map((e) => [e.irNodeId ?? "", e.id]));
  const unitAt = new Map<string, Unit>();
  const taken = new Set<string>();
  const extra = follower ? { follower } : {};
  for (const n of nodes) {
    const entry = entryAt.get(n.id);
    if (!DEFINES.has(n.type) || (n.parentId && !entry)) continue;
    let id = entry ?? `${file}:${n.name ?? n.id}`;
    // two definitions of one name (a Python overload, a conditional def): the line tells them apart
    if (taken.has(id)) id = `${id}@${n.line ?? 0}`;
    taken.add(id);
    unitAt.set(n.id, { id, file, name: n.name ?? n.id, kind: entry ? "entry-point" : n.type === "class_def" ? "class" : "function", line: n.line ?? 0, ...(entry ? { entry } : {}), ...extra });
  }
  const own = entryAt.get(REMAINDER);
  const rest: Unit = { id: own ?? `${file}:${REMAINDER}`, file, name: REMAINDER, kind: own ? "entry-point" : "remainder", line: 1, ...(own ? { entry: own } : {}), ...extra };
  const memo = new Map<string, Unit>();
  const unitOf = (nodeId: string | undefined): Unit => {
    const path: string[] = [];
    let cur = nodeId;
    while (cur) {
      const hit = unitAt.get(cur) ?? memo.get(cur);
      if (hit) { for (const p of path) memo.set(p, hit); return hit; }
      path.push(cur);
      // an id with no node of its own (a helper's synthetic part) still says where it sits
      cur = byId.get(cur)?.parentId ?? (byId.has(cur) ? undefined : cur.includes("/") ? cur.slice(0, cur.lastIndexOf("/")) : undefined);
    }
    for (const p of path) memo.set(p, rest);
    return rest;
  };
  return { units: [...unitAt.values(), rest], rest, unitOf, nodes };
}

/** The names a unit's own code spells, quoted text left out: a word inside a
 *  SQL string is not a use of a binding. */
const NAME_FIELDS = ["funcName", "callTarget", "preview", "value", "condition", "iterName", "annotation", "returns", "target"];
const NAME_LISTS = ["args", "params", "decorators", "bases", "superClasses"];
function namesIn(n: IrNode, into: Set<string>) {
  const read = (t: unknown) => {
    if (typeof t !== "string") return;
    const bare = t.replace(/"(?:[^"\\\n]|\\.)*("|$)|'(?:[^'\\\n]|\\.)*('|$)/g, " ");
    for (const m of bare.matchAll(/[A-Za-z_$][\w$]*/g)) into.add(m[0]);
  };
  for (const k of NAME_FIELDS) read(n[k]);
  for (const k of NAME_LISTS) if (Array.isArray(n[k])) for (const x of n[k] as unknown[]) read(x);
  if (n.paramTypes && typeof n.paramTypes === "object") for (const t of Object.values(n.paramTypes as object)) read(t);
}

/** `x`, `x as y`, `* as y`, `default as y` → the imported name and the local one. */
function bindingOf(spelled: string): { imported: string; local: string } {
  const [imported, local] = spelled.split(" as ").map((s) => s.trim());
  return { imported, local: local ?? imported.split(".")[0] };
}

/** Writers of one table whose databases are known to differ are two stores. */
function splitByStore(ops: StoreOp[]): StoreOp[][] {
  const out: StoreOp[][] = [];
  for (const o of ops) {
    const home = out.find((g) => g.every((x) => sameStore(x.store ?? null, o.store ?? null).same !== false));
    if (home) home.push(o); else out.push([o]);
  }
  return out;
}

export function buildEvidence(facts: CandidateFacts): EvidenceGraph {
  const units = new Map<string, Unit>();
  const generated = new Set(facts.generated);
  const entries = new Map<string, Array<{ id: string; kind?: string; irNodeId?: string }>>();
  for (const e of facts.entryPoints) if (e.file) (entries.get(e.file) ?? entries.set(e.file, []).get(e.file)!).push(e);
  const read = new Map<string, ReturnType<typeof unitsOfFile>>();
  for (const file of Object.keys(facts.files).sort(byText)) {
    const u = unitsOfFile(file, facts.files[file], entries.get(file) ?? [], isTestFile(file) ? "test" : generated.has(file) ? "generated" : undefined);
    read.set(file, u);
    for (const x of u.units) units.set(x.id, x);
  }
  const entriesOf = new Map<string, string[]>();
  for (const u of units.values()) if (u.entry) (entriesOf.get(u.file) ?? entriesOf.set(u.file, []).get(u.file)!).push(u.id);

  /** A start that hooks up a file with entry points of its own does not own
   *  them: the outside reaches those directly. */
  const mounting = (from: Unit, to: Unit): string | undefined => {
    if (from.file === to.file) return undefined;
    const outside = (entriesOf.get(to.file) ?? []).filter((id) => id !== to.id || to.kind === "entry-point");
    if (!outside.length) return undefined;
    if (to.name === REMAINDER) return "it hooks up a file with entry points of its own";
    if (from.name === REMAINDER && to.entry) return "it hooks up an entry point the outside starts by itself";
    return undefined;
  };
  const edges = new Map<string, EvidenceEdge>();
  const add = (e: EvidenceEdge) => { if (e.from !== e.to) edges.set(`${e.type}|${e.from}|${e.to}|${e.file}|${e.line}`, e); };
  const link = (type: "call" | "import", from: Unit, to: Unit, line: number) => {
    const why = mounting(from, to);
    add({ type, from: from.id, to: to.id, file: from.file, line, ...(why ? { notJoining: why } : {}) });
  };

  // calls, as the linkers resolved them
  const called = new Map<string, Set<string>>();
  for (const [file, r] of read) {
    const lines = new Map(r.nodes.map((n) => [n.id, n.line ?? 0]));
    for (const e of facts.files[file].edges ?? []) {
      if (e.type !== "reference") continue;
      const target = read.get(e.targetFile ?? file);
      if (!target) continue;
      const from = r.unitOf(e.source), to = target.unitOf(e.target);
      // a use of the file's own module-level names says only that they share a
      // file, and module-level code that is no program hooks its functions up
      if (from.id === to.id || (from.file === to.file && (to.name === REMAINDER || (from.name === REMAINDER && !from.entry)))) continue;
      link("call", from, to, lines.get(e.source) ?? from.line);
      (called.get(from.id) ?? called.set(from.id, new Set()).get(from.id)!).add(to.file);
    }
  }

  // imports: which symbol uses the binding, when its code shows it
  const importsOf = new Map<string, ImportEdge[]>();
  for (const e of facts.imports) if (e.to && e.to !== e.from) (importsOf.get(e.from) ?? importsOf.set(e.from, []).get(e.from)!).push(e);
  for (const [file, list] of importsOf) {
    const r = read.get(file);
    if (!r) continue;
    const spelled = new Map<string, Set<string>>();
    for (const n of r.nodes) {
      if (IMPORTS.has(n.type)) continue;
      const u = r.unitOf(n.id).id;
      namesIn(n, spelled.get(u) ?? spelled.set(u, new Set()).get(u)!);
    }
    for (const e of list) {
      const target = read.get(e.to!);
      if (!target) continue;
      const names = r.nodes.filter((n) => IMPORTS.has(n.type) && n.line === e.line).flatMap((n) => n.names ?? []);
      const at = (imported: string) => target.units.find((u) => u.name === imported && u.name !== REMAINDER)
        ?? (imported === "default" ? target.unitOf(target.nodes.find((n) => n.isDefaultExport)?.id) : target.rest);
      let found = false;
      for (const b of names.map(bindingOf)) {
        for (const [uid, words] of spelled) {
          if (!words.has(b.local)) continue;
          found = true;
          // a linked call already says it, and says where
          if (!called.get(uid)?.has(e.to!)) link("import", units.get(uid)!, at(b.imported), e.line);
        }
      }
      if (!found) link("import", r.rest, names.length === 1 ? at(bindingOf(names[0]).imported) : target.rest, e.line);
    }
  }

  // stores: who writes, who reads
  const stores: EvidenceGraph["stores"] = new Map();
  const storeEdges = (id: string, writers: StoreOp[], readers: StoreOp[], defines: StoreOp[]) => {
    const s = { writers: new Set<string>(), readers: new Set<string>(), definedBy: new Set(defines.map((d) => d.file)) };
    for (const [op, list] of [["shared-write", writers], ["read", readers]] as const) {
      for (const o of list) {
        const u = read.get(o.file)?.unitOf(o.nodeId);
        if (!u || u.follower === "test") continue;
        (op === "read" ? s.readers : s.writers).add(u.id);
        add({ type: op, from: u.id, to: id, file: o.file, line: o.line, ...(op === "read" ? { notJoining: "reading a store is no claim to it" } : {}) });
      }
    }
    if (s.writers.size || s.readers.size) stores.set(id, s);
  };
  for (const t of facts.tables) {
    const order = (l: StoreOp[]) => [...l].sort((a, b) => byText(a.file, b.file) || a.line - b.line);
    const parts = splitByStore(order(t.writers));
    if (parts.length < 2) { storeEdges(`table:${t.table}`, t.writers, t.readers, t.migrations ?? []); continue; }
    for (const p of parts) storeEdges(`table:${t.table} (${p[0].store?.via ?? p[0].file})`, p, t.readers.filter((x) => sameStore(p[0].store ?? null, x.store ?? null).same !== false), []);
  }
  for (const f of facts.fileFamilies) storeEdges(`files:${f.key}`, f.writers, f.readers, []);

  // runtime hops, on their own axis
  const entryUnit = new Map<string, Unit>();
  for (const e of facts.entryPoints) { const r = e.file ? read.get(e.file) : undefined; if (r) entryUnit.set(e.id, r.unitOf(e.irNodeId)); }
  for (const c of facts.crossings.all) {
    if (c.fileOp) continue;
    const from = read.get(c.file)?.unitOf(c.nodeId);
    if (!from || from.follower) continue;
    for (const t of c.targets) {
      const to = entryUnit.get(t.entryPointId);
      if (to) add({ type: c.kind === "command" ? "launch" : "crossing", from: from.id, to: to.id, file: c.file, line: c.line ?? from.line, notJoining: "one program starting or calling another is where code runs, not who owns it" });
    }
  }
  return {
    units, stores, entriesOf, unitOfEntry: new Map([...entryUnit].map(([id, u]) => [id, u.id])), wrappers: new Set(facts.wrappers), coChange: facts.coChange ?? [],
    edges: [...edges.values()].sort((a, b) => byText(a.from, b.from) || byText(a.to, b.to) || byText(a.type, b.type) || a.line - b.line),
  };
}
