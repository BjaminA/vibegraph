// Quality layer, Run 3: the QualityFacts builder. PURE over a project
// envelope, a stack index and (optionally) a run delta; no fs, no live
// server state. The first four fields are a port of server.ts's
// buildCheckFacts (the grammar's CheckFacts), unchanged in meaning; the
// rest are the read-only handles Run 2's registry declared. (A handle may
// read a project file or git when a verb asks: readText, headText.)
//
// This is the THIRD site that assembles computeThreadContract's injection
// recipe (server.ts threadContractFor, test/example_fleet.test.mjs, here),
// so `contractOptsFor` is the shared builder. The other two are left as
// they are; a follow-up may point them here.

import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type { ReferenceFact, UnresolvedFact, ExternalCallFact } from "../constraint_grammar.ts";
import { flattenArgKeys, type CallSiteFact } from "../payload_check.ts";
import { computeThreadContract, type ThreadContract, type ContractInputThread } from "../thread_contract.ts";
import { buildStackIndex, contractStackForFile, type StackIndex } from "../stack.ts";
import { importGraph, workspacePackages, type ImportEdge } from "../import_graph.ts";
import { runsInForProject } from "../runs_in_project.ts";
import { dataZonesForProject } from "../data_zones.ts";
import { topologyFor } from "../topology_model.ts";
import type { TopologyModel } from "../../shared/topology_types.ts";
import { buildCrossingIndex } from "../crossings.ts";
import type { ArchModelRecord } from "../../shared/protocol.ts";
import type { FactNode, QualityFacts, RunDelta } from "./check_registry.ts";
import { languageForPath } from "../../shared/languages.ts";
import { fullCallName } from "../../shared/call_names.ts";
import { dataFacts } from "../data_check_facts.ts";
import { fileCoverage } from "../read_status.ts";

interface IrNodeLike {
  id: string; type: string; parentId?: string | null; line?: number; col?: number;
  name?: string; funcName?: string; callTarget?: string; effectKind?: string | null; paramTypes?: Record<string, string>;
  params?: string[]; condition?: string; elseLine?: number; exceptType?: string | null; bodyEmpty?: boolean; declared?: string; swallows?: boolean;
  iterName?: string; valueKind?: string; argKeys?: unknown;
}
interface IrEdgeLike { type?: string; source?: string; target?: string; targetFile?: string; qualifiedTarget?: string }
export interface EnvelopeLike {
  files: Record<string, { nodes?: IrNodeLike[]; edges?: IrEdgeLike[]; language?: string }>;
  threads: Array<ContractInputThread & { entryPointId?: string | null }>;
  entryPoints: Array<{ id: string; kind: string; file: string; irNodeId: string; framework?: string | null }>;
}

export interface FactsInput {
  envelope: EnvelopeLike;
  root: string;
  commit: string;
  /** The thread under check, when a verb is thread-scoped. */
  entryPointId?: string;
  /** The files under check, when a verb is file-scoped (a packet's edit scope). */
  scopeFiles?: readonly string[];
  stack?: StackIndex;
  /** builds the architecture model, asked only by a broker-allows rule
   *  (src/server/check_arch_model.ts: `archModelForChecks`) */
  archModel?: (stack: StackIndex) => ArchModelRecord | null;
  runDelta?: RunDelta | null;
  /** files that failed to parse, when the caller's loader has them (the CLI's
   *  does); absent, coverage holds the IR's own `degraded` marks alone */
  parseErrors?: Record<string, unknown> | null;
}

/** The server's injection recipe for computeThreadContract, shared. */
export function contractOptsFor(env: EnvelopeLike, stack: StackIndex, prebuilt: ReturnType<typeof buildCrossingIndex> | null = null) {
  // 2026-10-20: the caller's index when it has one, else built when a
  // contract first asks: a check that never reads a contract paid 0.9 s for
  // it on a 743-file tree after every edit, and the prompt hook built two
  let crossings = prebuilt;
  // M-ARCH.1 — indexed once. Node ids are structural paths, so the same id
  // recurs across files (`module/main.fn`); the per-file map answers a
  // (file, id) lookup exactly and the global map answers "which file owns
  // this id" with the FIRST file, as the linear scan it replaces did. The
  // scans were O(files × nodes) per call and a 1128-file project makes
  // thousands of calls — most of a 6-minute export.
  const byFile = new Map<string, Map<string, unknown>>();
  const firstFile = new Map<string, string>();
  for (const [f, ir] of Object.entries(env.files)) {
    const m = new Map<string, unknown>();
    for (const n of ir.nodes ?? []) {
      if (!m.has(n.id)) m.set(n.id, n);
      if (!firstFile.has(n.id)) firstFile.set(n.id, f);
    }
    byFile.set(f, m);
  }
  const nodeFor = (file: string | null, irNodeId: string | null) => {
    if (!irNodeId) return null;
    if (file) return (byFile.get(file)?.get(irNodeId) as Record<string, unknown> | undefined) ?? null;
    const f = firstFile.get(irNodeId);
    return f ? (byFile.get(f)!.get(irNodeId) as Record<string, unknown>) : null;
  };
  const fileOfNode = (irNodeId: string) => firstFile.get(irNodeId) ?? null;
  return {
    nodeFor, reaches: [] as string[], reachedBy: [] as string[],
    stackFor: (f: string) => contractStackForFile(stack, f),
    fileOfNode,
    importsFor: (f: string) => stack.importsByFile?.[f] ?? [],
    localsFor: (f: string) => stack.localsByFile?.[f] ?? [],
    handlerFor: (f: string, irNodeId: string) => {
      const fnId = irNodeId.split("/").slice(0, 2).join("/");
      const ep = env.entryPoints.find((e) => e.kind === "route" && e.file === f && e.irNodeId === fnId);
      if (!ep) return null;
      const fn = (env.files[f]?.nodes ?? []).find((n) => n.id === fnId);
      return { framework: ep.framework ?? null, params: fn?.params ?? [] };
    },
    stackIndex: stack,
    crossingsFor: (id: string) => (crossings ??= buildCrossingIndex(env as never)).byThread[id] ?? [],
  };
}

function toFactNode(n: IrNodeLike, resolved: Set<string>): FactNode {
  const out: FactNode = {
    id: n.id, type: n.type, parentId: n.parentId ?? null,
    line: typeof n.line === "number" ? n.line : 0, col: typeof n.col === "number" ? n.col : 0,
  };
  if (n.effectKind !== undefined) out.effectKind = n.effectKind;
  if (n.paramTypes) out.paramTypes = n.paramTypes;
  if (n.params) out.params = n.params;
  if (typeof n.name === "string") out.name = n.name;
  if (typeof n.funcName === "string") out.funcName = n.funcName;
  if (typeof n.callTarget === "string") out.callTarget = n.callTarget;
  if (typeof n.condition === "string") out.condition = n.condition;
  if (typeof n.elseLine === "number") out.elseLine = n.elseLine;
  if (typeof n.iterName === "string") out.iterName = n.iterName;
  if (typeof n.valueKind === "string") out.valueKind = n.valueKind;
  if (n.exceptType !== undefined) out.exceptType = n.exceptType;
  if (n.bodyEmpty === true) out.bodyEmpty = true;
  if (typeof n.declared === "string") out.declared = n.declared;
  if (n.swallows === true) out.swallows = true;
  if (n.type === "call" || n.type === "assignment") out.resolved = resolved.has(n.id);
  return out;
}

/** The same facts read from one thread or one set of files (2026-11-06, h007).
 *  A thread changes which entry point a verb reads, nothing about the project:
 *  a build per thread walked every file again and kept the copy, 8.76 GiB on a
 *  115 MB envelope. Descriptors, not a spread: a spread would run every lazy
 *  getter, and a getter copied this way keeps its memo, shared with the original. */
export function scopedFacts(facts: QualityFacts, scope: { entryPointId?: string; scopeFiles?: readonly string[] }): QualityFacts {
  const out = Object.defineProperties({}, Object.getOwnPropertyDescriptors(facts)) as QualityFacts;
  return Object.assign(out, scope.entryPointId ? { entryPointId: scope.entryPointId } : {}, scope.scopeFiles ? { scopeFiles: scope.scopeFiles } : {});
}

export function buildQualityFacts(input: FactsInput): QualityFacts {
  const { envelope: env, root, commit } = input;
  let importEdgesMemo: ImportEdge[] | undefined;
  let runsInMemo: Record<string, "browser" | "server" | "both"> | undefined;
  let execMemo: { entryPoints: Array<{ id: string; file?: string }>; hops: any[] } | undefined;
  let archMemo: ArchModelRecord | null | undefined;
  let zonesMemo: { files: import("../file_zones.ts").FileZone[]; tables: import("../sql_zones.ts").SqlZone[] } | undefined;
  let topologyMemo: TopologyModel | undefined;
  const stack = input.stack ?? buildStackIndex(env as never, root);

  // ── the grammar's four fields, as server.ts builds them ──
  const references: ReferenceFact[] = [];
  const unresolved: UnresolvedFact[] = [];
  const externalCalls: ExternalCallFact[] = [];
  const definedNames = new Set<string>();
  // 2026-10-07 — each definition with its file, and each file's module path:
  // a rule target resolves to ONE definition (check_targets.ts)
  const definitions: Array<{ name: string; file: string }> = [];
  const modules: Record<string, string> = {};
  const nodesByFile = new Map<string, FactNode[]>();
  const referenceTargets = new Map<string, { toFile: string | null; toNodeId: string }>();
  const callSites: CallSiteFact[] = [];
  for (const [file, ir] of Object.entries(env.files)) {
    const resolved = new Set<string>();
    // 2026-11-15 (test:call-forms): a call the linker tied to a variable BINDING
    // (`b.charge()` where `b = importlib.import_module(…)` at module level gets an
    // edge to `module/b.assign`) is resolved to the receiver, not to a function:
    // for the candidate list below it stays unresolved
    const resolvedToDef = new Set<string>();
    const resolvedName = new Map<string, string>();
    for (const e of ir.edges ?? []) {
      if (e.type !== "reference" || typeof e.source !== "string") continue;
      resolved.add(e.source);
      if (!/\.assign(@\d+)?$/.test(String(e.target ?? ""))) resolvedToDef.add(e.source);
      const q = typeof e.qualifiedTarget === "string" ? e.qualifiedTarget : "";
      const fromQ = q.includes(":") ? q.slice(q.lastIndexOf(":") + 1) : "";
      const seg = String(e.target ?? "").split("/").filter((x) => x.endsWith(".fn")).pop() ?? "";
      const toName = fromQ || (seg ? seg.slice(0, -3) : "");
      if (!toName) continue;
      const toFile = typeof e.targetFile === "string" ? e.targetFile : null;
      references.push({ fromFile: file, fromNodeId: e.source, toFile, toName });
      resolvedName.set(e.source, toName);
      if (typeof e.target === "string") referenceTargets.set(`${file}:${e.source}`, { toFile, toNodeId: e.target });
    }
    const facts: FactNode[] = [];
    if (typeof (ir as { modulePath?: unknown }).modulePath === "string") modules[file] = (ir as { modulePath: string }).modulePath;
    else modules[file] = file.replace(/\.[A-Za-z0-9]+$/, "").split("/").join(".");
    const byIdHere = new Map((ir.nodes ?? []).map((m) => [m.id, m]));
    for (const n of ir.nodes ?? []) {
      if (n.type === "function_def" && typeof n.name === "string") {
        definedNames.add(n.name);
        // a method is `Cls.m` (how the linker names its calls), never `m`
        const parent = n.parentId ? byIdHere.get(n.parentId) : undefined;
        definitions.push({ name: parent?.type === "class_def" && typeof parent.name === "string" ? `${parent.name}.${n.name}` : n.name, file });
      }
      facts.push(toFactNode(n, resolved));
      // payload-keys: every call site with the keys it spells. An assignment
      // whose value is a call IS that call's node (parse_cst claims it).
      const callee = n.type === "call" ? (n.funcName ?? n.callTarget) : n.type === "assignment" ? n.callTarget : undefined;
      if (typeof callee === "string" && callee) {
        callSites.push({ file, nodeId: n.id, callee, resolvedName: resolvedName.get(n.id) ?? null, keys: flattenArgKeys(n.argKeys) });
      }
      // 2026-09-30 — every call the linker did not resolve into the project,
      // statements that ARE a call included (return f(), x = f()): the call
      // sites a check on an EXTERNAL API ("ledgerbox.get_blob", "*.get_blob")
      // reads. A separate list, so the verbs that read `unresolved` see
      // exactly what they saw before.
      const ext = n.type === "call" ? n.funcName : n.callTarget;
      if (typeof ext === "string" && ext && !resolved.has(n.id)) {
        // RC4 — and its full name through the file's imports, so `urllib.request.urlopen` matches a bare `urlopen(…)`
        const full = fullCallName(ext, ir.nodes ?? []);
        externalCalls.push({ file, label: ext, nodeId: n.id, ...(full && full !== ext ? { full } : {}) });
      }
      // 2026-11-13 (a false pass, found building a bench task): a statement that
      // IS a call (`x = f()`, `return f()`) is a call site too. While only bare
      // calls were read, `done = billing.charge(…)` through a module the linker
      // cannot resolve was no candidate, and `callers-only` read PASS on a tree that
      // broke its rule. Every reader of this list moves the safe way: a pass
      // becomes unverifiable, an absence unknown; nothing becomes violated.
      // 2026-11-15 (test:call-forms, every form that can hold a call): any node
      // that carries a call target is a call site (`raise f()`, `throw f()` too),
      // and the head of a chain (`f().g()`, kept as `chainHead`) is a call of its
      // own, a candidate unless an edge already resolved this node to its name.
      const head = (n as { chainHead?: { callee?: unknown } }).chainHead?.callee;
      if (typeof head === "string" && head && resolvedName.get(n.id) !== head.split(".").pop()) unresolved.push({ file, label: head });
      if (resolvedToDef.has(n.id)) continue;
      const label = n.type === "call" ? (typeof n.funcName === "string" ? n.funcName : "")
        : typeof n.callTarget === "string" ? n.callTarget : "";
      if (label) unresolved.push({ file, label });
    }
    nodesByFile.set(file, facts);
  }

  // ── thread handles ──
  const threads = new Map<string, ContractInputThread>();
  for (const t of env.threads) if (t.entryPointId) threads.set(t.entryPointId, t);
  const terminalKinds = new Map<string, "dynamic" | "unresolved">();
  for (const t of env.threads) {
    for (const n of t.nodes) {
      if ((n.kind === "dynamic" || n.kind === "unresolved") && n.irNodeId) terminalKinds.set(n.irNodeId, n.kind);
    }
  }

  // ── attribution, from the contracts (computed once, lazily) ──
  let attributions: Map<string, { tool: string; role: string; how: string; via?: string }> | null = null;
  const attributionIndex = () => {
    if (attributions) return attributions;
    attributions = new Map();
    const opts = contractOptsFor(env, stack);
    for (const t of env.threads) {
      let c: ThreadContract;
      try { c = computeThreadContract(t, opts as never); } catch { continue; }
      for (const ex of c.externals) {
        if (!ex.irNodeId || !ex.tool) continue;
        attributions.set(ex.irNodeId, { tool: ex.tool.tool, role: ex.tool.role, how: ex.tool.how, ...(ex.tool.via ? { via: ex.tool.via } : {}) });
      }
    }
    return attributions;
  };

  return {
    references,
    // 2026-11-04 (h002): what was not fully read, for the verbs to read
    coverage: fileCoverage(env.files ?? {}, input.parseErrors),
    // 2026-10-19 (PLAN-M-RULES M3) — parsed source files only: the stack
    // index also lists a MANIFEST (package.json, requirements.txt, Cargo.toml)
    // as using every tool it declares, and `import-only openai in
    // model/client.ts` read VIOLATED on a project whose one importer it was —
    // "imported outside model/client.ts: package.json". A manifest declares a
    // dependency; it imports nothing. (Stack policies read this map too.)
    importsByFile: Object.fromEntries(Object.entries(stack.byFile ?? {}).filter(([f]) => f in (env.files ?? {})).map(([f, tools]) => [f, [...(tools as string[])]])),
    // 2026-10-01 — the project import graph, for the `layer` verb (lazily
    // read: only that verb looks).
    parsedFiles: Object.keys(env.files ?? {}),
    irFiles: env.files as Record<string, any>,
    // 2026-10-02 — the declared topology, read when a topology rule asks.
    // the derived topology too (topology_model.ts): one model everywhere
    get topology() { return (topologyMemo ??= topologyFor(root, env as never, stack)); },
    get importEdges() { return (importEdgesMemo ??= importGraph(env.files as never, workspacePackages(root))); },
    // 2026-10-28: where each file runs, for import-only scoped to it
    // 2026-10-28: the file-cache and SQL zones, for writers-only
    // 2026-10-28: every command, tool and HTTP hop, for runs-through
    get execGraph() { return (execMemo ??= { entryPoints: (env.entryPoints ?? []) as never, hops: buildCrossingIndex(env as never).all as never }); },
    // 2026-11-02 (M-BROKER): the architecture model, for broker-allows: its
    // broker boxes are what the check reads, so map and check agree. Handed
    // in (`input.archModel`) rather than imported: arch_envelope.ts reads this
    // module, and the grammar's type graph must not grow the whole map
    get archModel() {
      if (archMemo === undefined) { try { archMemo = input.archModel?.(stack) ?? null; } catch { archMemo = null; } }
      return archMemo;
    },
    get dataZones() { return (zonesMemo ??= (({ files, tables }) => ({ files, tables }))(dataZonesForProject(root, env as never))); },
    get runsIn() { return (runsInMemo ??= Object.fromEntries(Object.entries(runsInForProject(root, env as never, this.importEdges).byFile).map(([f, p]) => [f, p.where]))); },
    // 2026-10-29: where a file imports a tool (its first import node naming it)
    importLineOf: (file: string, tool: string) => {
      const n = ((env.files?.[file] as { nodes?: Array<{ type: string; module?: string; names?: string[]; line?: number }> } | undefined)?.nodes ?? [])
        .find((x) => (x.type === "import_from" || x.type === "import")
          && (x.module ? [x.module] : (x.names ?? []).map((s) => String(s).split(" as ")[0].trim()))
            .some((m) => m === tool || m.startsWith(`${tool}/`) || m.startsWith(`${tool}.`)));
      return n?.line ?? null;
    },
    definedNames: [...definedNames],
    definitions,
    modules,
    unresolved,
    externalCalls,
    callSites,
    commit,
    ...(input.entryPointId ? { entryPointId: input.entryPointId } : {}),
    ...(input.scopeFiles ? { scopeFiles: input.scopeFiles } : {}),
    nodesByFile: (file) => nodesByFile.get(file) ?? null,
    // The stamped language first; the REGISTRY when a payload predates the
    // stamp. Was a hardcoded `.py` check, which the language audit rightly
    // calls extension routing outside the registry.
    languageOf: (file) => env.files[file]?.language ?? languageForPath(file)?.id ?? null,
    threadOf: (ep) => {
      const t = threads.get(ep);
      if (!t) return null;
      return { seed: t.seed, nodes: t.nodes as never, edges: t.edges as never, filesReached: t.filesReached ?? [] };
    },
    terminalKindOf: (_file, irNodeId) => terminalKinds.get(irNodeId) ?? null,
    attributionOf: (_file, irNodeId) => attributionIndex().get(irNodeId) ?? null,
    referenceTargetOf: (file, irNodeId) => referenceTargets.get(`${file}:${irNodeId}`) ?? null,
    runDelta: () => input.runDelta ?? null,
    // 2026-10-30: the integrity kinds (integrity_checks.ts)
    toolRoles: Object.fromEntries((stack.tools ?? []).filter((t) => t.origin !== "project").map((t) => [t.tool, t.role])),
    // 2026-10-30: the data kinds (data_checks.ts): the data map, built once on first ask, with the code
    ...dataFacts(root, env as never),
    readText: (rel) => { try { return readFileSync(join(root, rel), "utf-8"); } catch { return null; } },
    changedFiles: () => (input.runDelta ? input.runDelta.entries.map((e) => e.file) : null),
    headText: (rel) => { try { return execFileSync("git", ["show", `HEAD:./${rel}`], { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; } },
  };
}
