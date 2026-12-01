// THE I/O EFFECTS A PROJECT ADDS (2026-11-03, M-DECLARED.3), the second
// registry (stated_registry.ts). The shipped catalogue (scripts/io_effects.json)
// knows the common data libraries and the parser stamps those; a project's own
// writer (`write_manifest(path, data)`) or a library the catalogue does not
// know is said here:
//
//   .vibegraph/io-effects.json   { call: "write_manifest", op: "write", path: 0 }
//                                { call: "*.to_feather", op: "write", path: 0 }
//
// An AGREED entry is applied when the zones are built, to the calls the parser
// left unstamped; it feeds the zones and the contracts, not the run floor (the
// parser's stamps are the floor's, and an entry is not a parse). The gap
// report says which calls look like reads and writes and are covered by
// nothing, and a project function that writes or reads its own parameter is
// proposed as an entry (zero tokens; a person agrees it).

import * as path from "path";
import catalogue from "../../scripts/io_effects.json" with { type: "json" };
import { defineRegistryKind, type RegistryEntry } from "./stated_registry.ts";
import type { FileOp } from "./file_zones.ts";
import { PyPathIndex, pyArgPath } from "./py_file_ops.ts";
import { pyImportNames } from "../shared/py_imports.ts";
import { callsInText } from "./dataflow_text.ts";
import { isTestFile } from "../shared/path_match.ts";

export interface IoEffectWhat { call: string; op: "read" | "write"; path: number }

// `module.fn` / `fn` / `*.method`, or a project function by the linker's
// name for it, `module:fn` / `module:Class.method` / `module:Class`
const CALL = /^(\*\.)?[A-Za-z_]\w*(\.[A-Za-z_]\w*)*(:[A-Za-z_]\w*(\.[A-Za-z_]\w*)?)?$/;

export const IO_EFFECTS = defineRegistryKind<IoEffectWhat>({
  kind: "io-effects",
  file: path.join(".vibegraph", "io-effects.json"),
  validateWhat(w) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return "what is an object: { call, op, path }";
    const x = w as Record<string, unknown>;
    if (typeof x.call !== "string" || !CALL.test(x.call)) return "call is a function (`module.fn`, `fn`, a project function `module:fn`) or `*.method`";
    if (x.op !== "read" && x.op !== "write") return "op is read or write";
    if (!Number.isInteger(x.path) || (x.path as number) < 0 || (x.path as number) > 9) return "path is the position of the argument that names the file (0 for the first)";
    return null;
  },
  same: (a, b) => a.call === b.call && a.op === b.op,
  describe: (w) => `${w.call}(…) ${w.op === "write" ? "writes" : "reads"} the file its argument ${w.path} names`,
});

/** The shipped catalogue's calls, for the gap report. */
const SHIPPED = new Set((catalogue as { effects: Array<{ call: string }> }).effects.map((e) => e.call));

type Node = Record<string, any>;
// the IR's own `language` (as script_zones.ts reads it), not the registry: the
// registry imports protocol.ts, which the grammar's strict type closure keeps out
type Files = Record<string, { nodes?: Node[]; edges?: Array<Record<string, any>>; modulePath?: string; language?: string }>;

const aliasesOf = (nodes: Node[]): Map<string, string> => {
  const out = new Map<string, string>();
  for (const n of nodes) {
    if (n.type !== "import" && n.type !== "import_from") continue;
    for (const x of pyImportNames(n)) out.set(x.binding, x.name ? `${x.spelled}.${x.name}` : x.spelled);
  }
  return out;
};
const fullName = (callee: string, aliases: Map<string, string>): string => {
  const [head, ...rest] = callee.split(".");
  const h = aliases.get(head);
  return h ? [h, ...rest].join(".") : callee;
};
/** Does an entry cover a call? A project function is matched by the
 *  linker's answer for the call (`target`, its qualifiedTarget), never by a
 *  name: a helper called `read` is not every `x.read(…)`. */
const covers = (call: string, callee: string, full: string, target?: string) =>
  call.includes(":") ? target === call
    : call.startsWith("*.") ? callee.includes(".") && callee.endsWith(call.slice(1)) : call === full || call === callee;
/** call node id → the project function it reaches, as `module:qualname`: the
 *  linker's cross-file edges carry it; a same-file call's edge names the
 *  function's node, whose id spells it */
const targetsOf = (ir: { edges?: Array<Record<string, any>>; modulePath?: string }): Map<string, string> => {
  const out = new Map<string, string>();
  for (const e of ir.edges ?? []) {
    if (e.type !== "reference") continue;
    const q = typeof e.qualifiedTarget === "string" ? e.qualifiedTarget : typeof e.target === "string" ? qualName({ id: e.target }, String(ir.modulePath ?? "")) : null;
    if (q) out.set(String(e.source), q);
  }
  return out;
};

/** The zone ops the agreed entries add, from calls the parser left unstamped. */
export function projectIoOps(files: Files, entries: ReadonlyArray<RegistryEntry<IoEffectWhat>>, keyOf: (family: string) => string, index = new PyPathIndex(files as never)): FileOp[] {
  if (!entries.length) return [];
  const out: FileOp[] = [];
  for (const [file, ir] of Object.entries(files)) {
    if (ir.language !== "python") continue;
    const nodes = ir.nodes ?? [];
    const aliases = aliasesOf(nodes);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const targets = targetsOf(ir);
    for (const n of nodes) {
      const callee = String(n.funcName ?? n.callTarget ?? "");
      if (!callee || n.effectKind) continue;
      const full = fullName(callee, aliases);
      const e = entries.find((x) => covers(x.what.call, callee, full, targets.get(n.id)));
      const arg = e ? (n.args ?? [])[e.what.path] : undefined;
      if (!e || !arg) continue;
      const text = pyArgPath(file, arg, index);
      const fam = text ? index.family(file, text) : null;
      if (!fam?.family) continue;
      let p = n.parentId ? byId.get(n.parentId) : undefined;
      while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined;
      out.push({ op: e.what.op, family: fam.family, key: keyOf(fam.family), file, line: n.line ?? 0, fn: p?.name ?? "(module)", nodeId: n.id, via: `${callee} (io-effects ${e.id}), ${fam.via}` });
    }
  }
  return out;
}

// ── the gap report ─────────────────────────────────────────────────────

const IO_SHAPED = /(^|\.)(to_[a-z]\w*|write\w*|save\w*|dump|export\w*|persist\w*|read_[a-z]\w*|load|load_[a-z]\w*|from_file)$/;
const NOT_A_FILE = /(^|\.)(loads|dumps|to_dict|to_list|to_numpy|to_records|to_string|to_frame|to_series|to_datetime|to_numeric|to_timedelta|to_period|to_timestamp|to_pydatetime|to_tuple|to_bytes|to_markdown|to_latex|to_html|to_clipboard|to_sql|to_gbq|to_pandas|to_arrow|to_polars|read|write|readline|readlines|writelines|flush)$|^(json|pickle|yaml|marshal|toml|tomllib|csv)\.(load|safe_load|reader|writer|DictReader|DictWriter)$/;
/** The linker's name for a function a node sits in: `module:fn`, `module:Class.method`;
 *  a constructor is its class (`module:Class`); a nested function has none. */
function qualName(fn: Node, modulePath: string): string | null {
  const segs = String(fn.id).split("/").filter((x) => /\.(class|fn)$/.test(x));
  if (!segs.length || segs.filter((x) => x.endsWith(".fn")).length > 1 || !segs[segs.length - 1].endsWith(".fn")) return null;
  const names = segs.map((x) => x.replace(/\.(class|fn)$/, ""));
  if (names[names.length - 1] === "__init__" && names.length > 1) names.pop();
  else if (/^__\w+__$/.test(names[names.length - 1])) return null;
  return modulePath ? `${modulePath}:${names.join(".")}` : null;
}

export interface IoGap { call: string; sites: Array<{ file: string; line: number }>; }
export interface IoHelper { call: string; name: string; op: "read" | "write"; path: number; file: string; line: number; uses: number }

/** Calls shaped like a read or a write that nothing covers, and the
 *  project's functions that write or read their own parameter. */
export function ioEffectGaps(files: Files, entries: ReadonlyArray<RegistryEntry<IoEffectWhat>> = []): { gaps: IoGap[]; helpers: IoHelper[] } {
  const gaps = new Map<string, IoGap>();
  const helpers = new Map<string, IoHelper>();
  const linked = new Map<string, number>();
  for (const ir of Object.values(files)) for (const t of targetsOf(ir).values()) linked.set(t, (linked.get(t) ?? 0) + 1);
  for (const [file, ir] of Object.entries(files)) {
    if (ir.language !== "python") continue;
    const nodes = ir.nodes ?? [];
    const aliases = aliasesOf(nodes);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const targets = targetsOf(ir);
    for (const n of nodes) {
      const callee = String(n.funcName ?? n.callTarget ?? "");
      if (!callee || callee.startsWith("?")) continue;
      // a function that writes or reads its own parameter is a helper
      if (n.effectKind === "fs" && (n.effectOp === "write" || n.effectOp === "read")) {
        let fn = n.parentId ? byId.get(n.parentId) : undefined;
        while (fn && fn.type !== "function_def") fn = fn.parentId ? byId.get(fn.parentId) : undefined;
        const params: string[] = (fn?.params ?? []).map((p: string) => String(p).split(/[:=]/)[0].trim().replace(/^\*+/, "")).filter((p: string) => p !== "self" && p !== "cls");
        // the path is the parameter: `{p}/…` in the stamp, or `p` itself an
        // argument (`open(p, "w")`, `df.to_parquet(p)`, where p has no type)
        // (a dump writes to a file OBJECT, `json.dump(rows, f)`: never a path)
        const dump = /(^|\.)(dump|safe_dump|dump_all)$/.test(callee);
        const named = typeof n.fsPath === "string" ? /^\{([A-Za-z_]\w*)\}/.exec(n.fsPath)?.[1] : dump ? undefined : String((n.args?.length ? n.args : callsInText(n.preview ?? "").find((c) => c.callee === callee)?.args ?? [])[0] ?? "").trim();
        const at = named && fn ? params.indexOf(named) : -1;
        const qn = fn && at >= 0 && !isTestFile(file) ? qualName(fn, String(ir.modulePath ?? "")) : null;
        if (qn && !helpers.has(qn)) helpers.set(qn, { call: qn, name: fn!.name, op: n.effectOp, path: at, file, line: fn!.line ?? 0, uses: 0 });
        continue;
      }
      // a call into the project is project code: its reads and writes are seen inside it
      if (n.effectKind || targets.has(n.id) || !IO_SHAPED.test(callee) || NOT_A_FILE.test(callee)) continue;
      const full = fullName(callee, aliases);
      if (SHIPPED.has(full) || [...SHIPPED].some((c) => c.startsWith("*.") && callee.endsWith(c.slice(1)))) continue;
      if (entries.some((e) => covers(e.what.call, callee, full))) continue;
      const key = full.includes(".") && aliases.has(callee.split(".")[0]) ? full : callee.includes(".") ? `*.${callee.split(".").pop()}` : callee;
      const g = gaps.get(key) ?? gaps.set(key, { call: key, sites: [] }).get(key)!;
      g.sites.push({ file, line: n.line ?? 0 });
    }
  }
  for (const h of helpers.values()) h.uses = linked.get(h.call) ?? 0;
  return {
    gaps: [...gaps.values()].sort((a, b) => b.sites.length - a.sites.length),
    helpers: [...helpers.values()].filter((h) => h.uses > 0 && !entries.some((e) => e.what.call === h.call)).sort((a, b) => b.uses - a.uses),
  };
}

/** The facts' proposals: one entry per helper that writes or reads its parameter. */
export function proposeIoEffects(helpers: IoHelper[], now = new Date()): RegistryEntry<IoEffectWhat>[] {
  return helpers.map((h) => ({
    id: `helper:${h.call.replace(/:/g, ".")}`, what: { call: h.call, op: h.op, path: h.path },
    cite: [`${h.file}:${h.line}`], status: "proposed" as const, by: "facts" as const, at: now.toISOString(),
    why: `${h.name} (${h.file}:${h.line}) ${h.op === "write" ? "writes" : "reads"} the file its argument ${h.path} names; ${h.uses} call(s) of it the linker follows`,
  }));
}
