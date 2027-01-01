// UNTRUSTED INPUT → DANGEROUS SINK (2026-09-29, Ben: "a data-flow fact, for
// example request input reaches subprocess / SQL without a guard").
//
// A deliberately simple taint pass over the IR every frontend already emits
// — an assignment's target name and value text, each call argument's text,
// a function's parameters, an `if`'s condition, and the linker's reference
// edges from a call to the function it reaches. It follows NAMES:
//
//   SOURCE   what an untrusted caller sends, by the caller-trust table
//            (src/shared/caller_trust.ts, 2026-10-23): the parameters of an
//            entry point (a route, an MCP tool a model calls, a Worker
//            handler), of a registered callback (a socket's message, an
//            inline route, a queue consumer, an AI SDK tool's `execute`) and
//            of a decorated function (`@mcp.tool()`), destructured or not;
//            and the values whose text says where they came from (request
//            data, the command line, argparse, input(), a model's function
//            call). Every finding names its caller.
//   FLOW     a name assigned from an expression that mentions a tainted name
//            (or a source) is tainted; a loop target over a tainted iterable
//            is tainted; a tainted argument taints the callee's parameter
//            it binds to (positional or keyword), across files.
//   CLEANED  a value produced by a type conversion or an escaper (int(),
//            float(), Number(), parseInt(), shlex.quote(), escape…) is not
//            tainted.
//   SINK     command — a shell string (os.system, os.popen, subprocess with
//            shell=True, child_process exec / execSync, eval / sh -c /
//            bash -c in bash, a command word that is a tainted variable);
//            argument — a list-form subprocess / spawn / execFile argument;
//            sql — the QUERY TEXT of execute / executemany / executescript /
//            query / raw / prepare (a value passed as a separate parameter
//            is parameterised, and is NOT a finding); code — eval / exec /
//            new Function.
//   GUARD    an `if` condition between source and sink that mentions the
//            value, or (2026-10-17, from a field run where a script's
//            `guard_rel_script "$REL"` sat 44 lines above its exec) a call
//            written at or before the sink to a guard-named function
//            (guard* / validate* / verify* / assert* / ensure* / check_* /
//            is_valid* …) that takes the value or the value it came from:
//            reported as "guarded — verify the check", never as safe.
//
// What it CANNOT see, stated on every report: it is name-based and
// flow-insensitive (the order of statements is not modelled — it may flag a
// value re-assigned from a clean source first); a value stored in an object
// attribute or a container element and read back is not followed; dynamic
// dispatch and unresolved calls are not followed; a guard is a condition
// that mentions the value, not a proof that it validates. A finding is a
// place to look, and the absence of findings is not a clean bill.
//
// Pure: files in, findings out.

import { languageById, languageForPath } from "../shared/languages.ts";
import { CALLER_ROWS, VALUE_SOURCES, type CallerRow, type CallerTrust } from "../shared/caller_trust.ts";
import { boundNames, callsInText, codeOf, mentions, paramNames, type Lang } from "./dataflow_text.ts";
import { seedCallerSources } from "./dataflow_sources.ts";
import { climbUpstream, threadsWalking, type Upstream } from "./dataflow_upstream.ts";
import { buildCrossingIndex } from "./crossings.ts";
import { KIND_ROLE, cleanedFor, jsxSinkOf, sinkOf, targetSinkOf, type SinkKind } from "./dataflow_sinks.ts";
import { FIXED_ORIGIN, SINK_ROWS, type SinkRole, type SinkRow } from "../shared/sink_roles.ts";
export { boundNames, callsInText, codeOf, paramNames } from "./dataflow_text.ts";
export type { SinkKind } from "./dataflow_sinks.ts";

export interface DataflowFinding {
  kind: SinkKind;
  /** the kind in the role vocabulary specs use (src/shared/sink_roles.ts) */
  role: SinkRole;
  /** what the sink does with the value, when the row says (a markdown component loads images) */
  note?: string;
  /** the value is also read from a database row or an API response, which is not followed */
  secondOrder?: { from: string; line: number | null };
  /** high: reaches the sink with no condition on the way; review: a
   *  condition mentions it (verify), or an argument-level sink; info: only an
   *  operator reaches it, since nothing less trusted runs its entry point
   *  (dataflow_upstream.ts, 2026-10-28). */
  severity: "high" | "review" | "info";
  /** a less-trusted caller that runs this operator-input path, and the hops */
  upstream?: Upstream;
  /** `caller`: who sent the value (src/shared/caller_trust.ts) */
  source: { file: string; line: number | null; what: string; caller?: string; trust?: CallerTrust };
  sink: { file: string; nodeId: string; line: number | null; text: string; fn: string };
  /** the functions the value passed through, source first. */
  path: string[];
  guard: string | null;
  /** what the guard is: an `if` naming the value, or a guard-named call taking it */
  guardKind?: "condition" | "call";
  entryPointIds: string[];
}

export interface DataflowReport {
  findings: DataflowFinding[];
  sources: number;
  functionsReached: number;
  limits: string[];
}

interface IrNode { id: string; type: string; parentId?: string | null; line?: number; name?: string; params?: string[]; preview?: string; value?: string; callTarget?: string; funcName?: string; args?: string[]; effectKind?: string; condition?: string; target?: string; iterName?: string; module?: string; names?: string[]; decorators?: string[]; callbackParams?: Array<{ arg: number; params: string[] }>; callbackOf?: { call: string; arg: number; key: string }; jsx?: boolean; jsxChildren?: string[] }
interface IrFile { nodes?: IrNode[]; edges?: Array<{ source: string; target: string; type: string; targetFile?: string }>; language?: string }
interface EntryLike { id: string; kind?: string; file?: string; irNodeId?: string; framework?: string | null; metadata?: Record<string, unknown> }
interface ThreadLike { entryPointId?: string | null; nodes?: Array<{ file?: string | null; irNodeId?: string | null }> }

export const DATAFLOW_LIMITS = [
  "name-based and flow-insensitive: statement order is not modelled",
  "a value stored in an object attribute or a container element and read back is not followed",
  "dynamic dispatch and unresolved calls are not followed",
  "an entry point or a callback is a source only when the caller table (src/shared/caller_trust.ts) has a row for it, and a callback only when its file imports the module the row names",
  "a sink is a call the role table (src/shared/sink_roles.ts) or a ratified software spec names; a spec's operation is matched by its method name in a file that imports the spec's package, not by tracing where the receiver came from",
  "a value that goes into a database, an API or a file and comes back out is not followed (second-order input)",
  "a guard is a condition that mentions the value, or a call to a guard-named function that takes it — not proof that it validates",
  "a command-line argument takes the trust of the least trusted caller that runs its program, up to five command, tool or HTTP hops back; a check made on the way (a dispatcher's allow-list) is not weighed, and with no such caller it is operator only",
  "no findings is not a clean bill: it means none of these patterns matched",
];

// ── language helpers ───────────────────────────────────────────────────

/** The IR's own language stamp first (it covers extensionless shebang
 *  scripts), then the registry — never an extension check of our own. */
function langOf(file: string, ir: IrFile): Lang {
  const id = languageById(ir.language)?.id ?? languageForPath(file)?.id;
  return id === "python" || id === "jsts" || id === "bash" ? id : "other";
}

// 2026-10-23: the value patterns live with the callers they come from (src/shared/caller_trust.ts)
const SOURCE_PATTERNS = VALUE_SOURCES;

const CLEANERS = /(?:^|[^\w.])(int|float|bool|Number|parseInt|parseFloat|Boolean|uuid\.UUID|UUID|shlex\.quote|quote|escape|escape_string|html\.escape|encodeURIComponent|sanitize\w*|clean\w*)\s*\(/;

/** A function whose name says it checks its argument: `guard_rel_script`,
 *  `validatePath`, `check_name`, `isSafeId`. Not `checkout`, not `ensure_dir`
 *  (it creates), not a bare `require` (in JS it loads a module), and never a
 *  call that is itself a sink (`subprocess.check_call`). Name-based, like CLEANERS. */
function isGuardCall(callee: string, lang: Lang): boolean {
  const last = callee.split(".").pop() ?? callee;
  if (lang === "jsts" && last === "require") return false;
  return /^(guard|validate|verify|assert|require)(?:$|[A-Z_]|[sd][A-Z_])/.test(last)
    || /^(check|is_?[Vv]alid|is_?[Ss]afe|is_?[Aa]llowed)(?:$|[A-Z_])/.test(last);
}

/** A node's own call and every call written inside its text. */
function callsOf(n: IrNode): Array<{ callee: string; args: string[]; own: boolean }> {
  const own = (n.funcName ?? n.callTarget) ? [{ callee: (n.funcName ?? n.callTarget)!, args: n.args ?? [], own: true }] : [];
  const text = n.type === "return_stmt" ? n.value ?? "" : n.type === "assignment" ? n.preview ?? "" : "";
  const inner = text ? callsInText(text).map((c) => ({ ...c, own: false })) : [];
  // A return / chain whose own call has no recorded args: take them from the text.
  if (own.length && !own[0].args.length) {
    const hit = inner.find((c) => c.callee === own[0].callee);
    if (hit) own[0].args = hit.args;
  }
  return [...own, ...inner.filter((c) => !own.some((o) => o.callee === c.callee))];
}

// ── the index ──────────────────────────────────────────────────────────

interface Fn { file: string; id: string; name: string; params: string[]; nodes: IrNode[]; lang: Lang }

function paramName(p: string, lang: Lang): string {
  let s = p.trim().replace(/^\*{1,2}|^\.\.\./, "");
  s = s.split(/[:=?]/)[0].trim();
  return lang === "bash" ? s : s.replace(/^[{[].*/, "");
}

function buildIndex(files: Record<string, IrFile>) {
  const fns = new Map<string, Fn>();
  const nodeFn = new Map<string, string>();
  const calls = new Map<string, Array<{ file: string; fnId: string }>>();
  /** per file, the local names bound by an import from child_process */
  const shellImports = new Map<string, Set<string>>();
  /** per file, every module it imports (a role row is evidence-gated on them) */
  const imported = new Map<string, Set<string>>();
  for (const [file, ir] of Object.entries(files)) {
    const lang = langOf(file, ir);
    const mods = new Set<string>();
    imported.set(file, mods);
    for (const n of ir.nodes ?? []) {
      const mod = (n as { module?: string }).module;
      if ((n.type === "import_from" || n.type === "import") && mod) mods.add(mod);
      if (n.type === "import") for (const m of n.names ?? []) mods.add(m.split(/\s+as\s+/)[0].trim());
      if (n.type !== "import_from" || !mod || !/^(node:)?child_process$/.test(mod)) continue;
      const set = shellImports.get(file) ?? shellImports.set(file, new Set()).get(file)!;
      for (const raw of (n as { names?: string[] }).names ?? []) {
        const [orig, alias] = raw.split(/\s+as\s+/);
        set.add((alias ?? orig).trim());
        if (!alias) set.add(orig.trim());
      }
    }
    const byId = new Map((ir.nodes ?? []).map((n) => [n.id, n]));
    const moduleKey = `${file}::module`;
    fns.set(moduleKey, { file, id: "module", name: "<module>", params: [], nodes: [], lang });
    for (const n of ir.nodes ?? []) if (n.type === "function_def") fns.set(`${file}::${n.id}`, { file, id: n.id, name: n.name ?? n.id, params: n.params ?? [], nodes: [], lang });
    for (const n of ir.nodes ?? []) {
      if (n.type === "function_def") continue;
      let cur = n.parentId ? byId.get(n.parentId) : undefined;
      while (cur && cur.type !== "function_def") cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      const key = cur ? `${file}::${cur.id}` : moduleKey;
      fns.get(key)!.nodes.push(n);
      nodeFn.set(`${file}::${n.id}`, key);
    }
    for (const e of ir.edges ?? []) {
      if (e.type !== "reference") continue;
      const k = `${file}::${e.source}`;
      (calls.get(k) ?? calls.set(k, []).get(k)!).push({ file: e.targetFile ? relTarget(e.targetFile, files) : file, fnId: e.target });
    }
  }
  // the functions of one file, in `fns` order: asked per module-level value and per finding
  const inFile = new Map<string, Array<[string, Fn]>>();
  for (const e of fns) (inFile.get(e[1].file) ?? inFile.set(e[1].file, []).get(e[1].file)!).push(e);
  return { fns, inFile, nodeFn, calls, shellImports, imported };
}

/** 2026-10-23 (a field review: a finding named a command-line argument as the
 *  source of a value that was really a field of an API response): where the
 *  sink's value is ALSO read from a database row or a response, a few
 *  assignments back, said beside the finding, since that input is not followed. */
const RESPONSE = /\.(json|text|blob|arrayBuffer)\s*\(\s*\)|\.fetch(one|all|many)\s*\(|\.(rows|data|body|records|items|result|results)\b|\.read\s*\(/;
function secondOrderOf(fn: Fn, name: string, depth = 0, seen = new Set<string>()): { from: string; line: number | null } | null {
  if (depth > 3 || seen.has(name)) return null;
  seen.add(name);
  for (const x of fn.nodes) {
    if (x.type !== "assignment" || !x.name || !boundNames(x.name).includes(name)) continue;
    const text = `${x.preview ?? ""}`;
    // a request's own body (`request.json()`) is first-order: the finding already names it
    if (SOURCE_PATTERNS[fn.lang].some((s) => s.re.test(codeOf(text, fn.lang)))) continue;
    if (x.effectKind === "db" || x.effectKind === "http" || RESPONSE.test(text)) return { from: text.slice(0, 80), line: x.line ?? null };
    for (const w of codeOf(text, fn.lang).match(/[A-Za-z_$][\w$]*/g) ?? []) {
      const hit = w !== name ? secondOrderOf(fn, w, depth + 1, seen) : null;
      if (hit) return hit;
    }
  }
  return null;
}

/** A reference edge may carry an absolute or a relative target file. */
function relTarget(targetFile: string, files: Record<string, IrFile>): string {
  if (targetFile in files) return targetFile;
  const hit = Object.keys(files).find((f) => targetFile.endsWith(`/${f}`) || targetFile === f);
  return hit ?? targetFile;
}

// ── the pass ───────────────────────────────────────────────────────────

interface Taint { what: string; file: string; line: number | null; path: string[]; guard: string | null; guardKind?: "condition" | "call"; caller?: string; trust?: CallerTrust; cleanedFor?: SinkRole[] }

/** `rows`: what the project's ratified software specs add to the sink and
 *  caller tables (software_store.ts ratifiedSpecRows). */
export function computeDataflow(env: { files: Record<string, IrFile>; entryPoints?: EntryLike[]; threads?: ThreadLike[]; rows?: { sinks?: SinkRow[]; callers?: CallerRow[] } }): DataflowReport {
  const { fns, inFile, nodeFn, calls, shellImports, imported } = buildIndex(env.files);
  const sinkRows = [...SINK_ROWS, ...(env.rows?.sinks ?? [])];
  const callerRows = [...CALLER_ROWS, ...(env.rows?.callers ?? [])];
  // name → taint, per function
  const tainted = new Map<string, Map<string, Taint>>();
  const work: string[] = [];
  let sources = 0;
  const seed = (fnKey: string, name: string, t: Taint) => {
    const m = tainted.get(fnKey) ?? tainted.set(fnKey, new Map()).get(fnKey)!;
    if (m.has(name)) return;
    m.set(name, t);
    work.push(fnKey);
  };

  // Parameters that carry a caller's input: entry points, registered
  // callbacks, decorated functions, by the caller-trust table (dataflow_sources.ts).
  sources += seedCallerSources(env.files, fns, nodeFn, env.entryPoints ?? [], seed, callerRows);
  // A shell script's positionals are its command line.
  for (const e of env.entryPoints ?? []) {
    if (!e.file || !e.irNodeId) continue;
    const key = `${e.file}::${e.irNodeId}`;
    const fn = fns.get(key);
    if (!fn) continue;
    const script = fn.lang === "bash" && (e.irNodeId === "module" || /(^|\/)main\.fn$/.test(e.irNodeId));
    if (script) for (const pos of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "@", "*"]) seed(key, pos, { what: `command-line argument $${pos} of ${e.id}`, file: fn.file, line: null, path: [fn.name], guard: null, caller: "whoever runs the command", trust: "operator" });
  }

  // Every function: its own sources and assignments, to a fixed point; each
  // new taint re-queues the function and any callee it reaches.
  for (const key of fns.keys()) work.push(key);
  const seenCall = new Set<string>();
  const guardText = new Map<string, string>(); // fnKey|name → condition
  const callGuards = new Map<string, { text: string; line: number }>(); // fnKey|name → the first guard-named call taking it
  const derivedFrom = new Map<string, string[]>(); // fnKey|name → the tainted names its assignment was built from
  // The guard that covers a value at a line: an `if` naming it, a guard call
  // written at or before that line, or either on a value it was built from
  // (`TASK="$2"` after `guard_rel_path "$2"`), a few assignments back.
  const guardFor = (key: string, name: string, t: Taint, atLine: number | null): { text: string; kind: "condition" | "call" } | null => {
    const one = (nm: string) => {
      const cond = guardText.get(`${key}|${nm}`);
      if (cond) return { text: cond, kind: "condition" as const };
      const call = callGuards.get(`${key}|${nm}`);
      return call && (atLine == null || call.line <= atLine) ? { text: `${call.text} (line ${call.line})`, kind: "call" as const } : null;
    };
    const seen = new Set<string>();
    let frontier = [name];
    for (let depth = 0; depth < 4 && frontier.length; depth++) {
      for (const nm of frontier) { seen.add(nm); const g = one(nm); if (g) return g; }
      frontier = frontier.flatMap((nm) => derivedFrom.get(`${key}|${nm}`) ?? []).filter((nm) => !seen.has(nm));
    }
    return t.guard ? { text: t.guard, kind: t.guardKind ?? "condition" } : null;
  };
  while (work.length) {
    const key = work.pop()!;
    const fn = fns.get(key)!;
    const m = tainted.get(key) ?? new Map<string, Taint>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of fn.nodes) {
        if (n.type === "assignment" && n.name) {
          const raw = `${n.preview ?? ""} ${n.callTarget ?? ""}(${(n.args ?? []).join(", ")})`;
          const code = codeOf(raw, fn.lang);
          const names = boundNames(n.name).filter((b) => !m.has(b));
          if (!names.length || CLEANERS.test(code)) continue;
          const src = SOURCE_PATTERNS[fn.lang].find((s) => s.re.test(code));
          const via = [...m.entries()].find(([name]) => mentions(code, name, fn.lang));
          const from = [...m.keys()].filter((name) => mentions(code, name, fn.lang));
          for (const b of names) {
            if (from.length) derivedFrom.set(`${key}|${b}`, from);
            if (src) {
              const what = fn.lang === "bash" ? `command-line argument ${src.re.exec(code)?.[0] ?? ""}` : `\`${(n.preview ?? "").slice(0, 60)}\``;
              const roles = cleanedFor(code);
              m.set(b, { what, file: fn.file, line: n.line ?? null, path: [fn.name], guard: null, caller: src.caller, trust: src.trust, ...(roles.length ? { cleanedFor: roles } : {}) }); sources++; changed = true;
            } else if (via) {
              // a cleaner for one role (path.basename) leaves the value tainted for every other
              const roles = cleanedFor(code);
              m.set(b, roles.length ? { ...via[1], cleanedFor: [...new Set([...(via[1].cleanedFor ?? []), ...roles])] } : { ...via[1] });
              changed = true;
            }
          }
        }
        if ((n.type === "for_loop" || n.type === "while_loop") && n.target && !m.has(n.target)) {
          const it = codeOf(n.iterName ?? n.condition ?? "", fn.lang);
          const via = [...m.entries()].find(([name]) => mentions(it, name, fn.lang));
          // 2026-10-28: the loop variable is built from what it iterates, so a
          // guard on that (`if (!SAFE.test(cn)) return` before `for (p of list(cn))`) covers it
          const from = [...m.keys()].filter((name) => mentions(it, name, fn.lang));
          if (from.length) derivedFrom.set(`${key}|${n.target}`, from);
          if (via) { m.set(n.target, { ...via[1] }); changed = true; }
        }
        // bash: `while read -r line` — the line is input.
        if (fn.lang === "bash" && n.type === "while_loop" && /^read\b/.test(n.condition ?? "")) {
          const v = (n.condition ?? "").split(/\s+/).filter((w) => /^\w+$/.test(w) && w !== "read").pop();
          if (v && !m.has(v)) { m.set(v, { what: `input read by \`${n.condition}\``, file: fn.file, line: n.line ?? null, path: [fn.name], guard: null }); sources++; changed = true; }
        }
        if (n.type === "if_stmt" && n.condition) {
          const code = codeOf(n.condition, fn.lang);
          for (const name of m.keys()) if (mentions(code, name, fn.lang)) guardText.set(`${key}|${name}`, n.condition.slice(0, 80));
        }
        const gc = (n.funcName ?? n.callTarget ?? "").trim();
        if ((n.type === "call" || n.type === "assignment") && gc && isGuardCall(gc, fn.lang) && !sinkOf(n, fn.lang, shellImports.get(fn.file))) {
          const code = codeOf((n.args ?? []).join(" "), fn.lang);
          const text = (fn.lang === "bash" ? `${gc} ${(n.args ?? []).join(" ")}` : `${gc}(${(n.args ?? []).join(", ")})`).slice(0, 80);
          for (const name of m.keys()) {
            const k = `${key}|${name}`;
            const prior = callGuards.get(k);
            if (mentions(code, name, fn.lang) && (!prior || (n.line ?? 0) < prior.line)) callGuards.set(k, { text, line: n.line ?? 0 });
          }
        }
      }
    }
    if (m.size) tainted.set(key, m);
    // A module-level value is in scope in every function of its file (a
    // global, or a closure over it) unless a parameter shadows it. Bash
    // positionals are not: a script's $1 is not a function's $1.
    if (fn.id === "module") {
      for (const [name, t] of m) {
        if (fn.lang === "bash" && /^[0-9@*]$/.test(name)) continue;
        for (const [otherKey, other] of inFile.get(fn.file) ?? []) {
          if (other.id === "module") continue;
          if (other.params.some((p) => paramName(p, other.lang) === name)) continue;
          seed(otherKey, name, { ...t, path: [...t.path, other.name] });
        }
      }
    }
    // Across calls: a tainted argument taints the callee's parameter.
    for (const n of fn.nodes) {
      if (n.type !== "call" && n.type !== "assignment" && n.type !== "return_stmt") continue;
      const targets = calls.get(`${fn.file}::${n.id}`) ?? [];
      const ownArgs = callsOf(n).find((c) => c.own)?.args ?? [];
      if (!targets.length || !ownArgs.length) continue;
      ownArgs.forEach((a, i) => {
        const kw = fn.lang === "python" ? /^(\w+)\s*=(?!=)\s*([\s\S]*)$/.exec(a) : null;
        const code = codeOf(kw ? kw[2] : a, fn.lang);
        if (CLEANERS.test(code)) return;
        const vs = SOURCE_PATTERNS[fn.lang].find((s) => s.re.test(code));
        const via = [...m.entries()].find(([name]) => mentions(code, name, fn.lang)) ?? (vs ? [null, { what: `\`${a.slice(0, 60)}\``, file: fn.file, line: n.line ?? null, path: [fn.name], guard: null, caller: vs.caller, trust: vs.trust }] as const : null);
        if (!via) return;
        for (const t of targets) {
          const tKey = `${t.file}::${t.fnId}`;
          const callee = fns.get(tKey);
          if (!callee) continue;
          const g = via[0] ? guardFor(key, via[0], via[1] as Taint, n.line ?? null) : null;
          const carry: Taint = { ...via[1], path: [...via[1].path, callee.name], guard: g?.text ?? via[1].guard, guardKind: g?.kind ?? (via[1] as Taint).guardKind };
          if (callee.lang === "bash") { seed(tKey, String(i + 1), carry); continue; }
          const names = callee.params.map((p) => paramName(p, callee.lang));
          const offset = names[0] === "self" || names[0] === "cls" ? 1 : 0;
          const target = kw ? kw[1] : names[i + offset];
          // a destructured parameter binds every name its pattern holds (2026-10-23)
          const bound = target && names.includes(target) ? [target] : kw ? [] : paramNames(callee.params[i + offset] ?? "", callee.lang);
          for (const b of bound) {
            const sk = `${tKey}|${b}`;
            if (!seenCall.has(sk)) { seenCall.add(sk); seed(tKey, b, carry); }
          }
        }
      });
    }
  }

  // Sinks: every function, since a source may be written in a sink's own
  // argument in a function that holds no tainted name.
  const findings: DataflowFinding[] = [];
  for (const [key, fn] of fns) {
    const m = tainted.get(key) ?? new Map<string, Taint>();
    const mods = imported.get(fn.file) ?? new Set<string>();
    for (const n of fn.nodes) {
      if (n.type !== "call" && n.type !== "assignment" && n.type !== "return_stmt") continue;
      // what this node can do with a value: its calls, its assignment target, its children
      const candidates: Array<{ sink: NonNullable<ReturnType<typeof sinkOf>>; pool: string[]; text: string }> = [];
      for (const c of callsOf(n)) {
        const sink = sinkOf({ ...n, funcName: c.callee, callTarget: c.callee, args: c.args, effectKind: c.own ? n.effectKind : undefined, jsx: c.own ? n.jsx : undefined }, fn.lang, shellImports.get(fn.file), mods, sinkRows);
        if (!sink) continue;
        // M-SQL (2026-11-01): SQL text the reader read is spliced only at its
        // holes (whole, never cut at 80); a tag's holes are bound parameters,
        // and a statement with no hole is parameterised
        const sql = c.own && sink.kind === "sql" ? (n as { sql?: { statements?: unknown[]; holes?: Array<{ expr: string; param?: boolean }> } }).sql : undefined;
        const pool = sql?.statements ? (sql.holes ?? []).filter((h) => !h.param).map((h) => h.expr)
          : sink.argIndex === "any" ? c.args : sink.argIndex === "callee" ? [c.callee] : typeof sink.argIndex === "number" ? [c.args[sink.argIndex] ?? ""] : [];
        candidates.push({ sink, pool, text: `${c.callee}(${c.args.join(", ")})` });
      }
      const target = n.type === "assignment" ? targetSinkOf(n, fn.lang, mods, sinkRows) : null;
      if (target) candidates.push({ sink: target, pool: [n.preview ?? ""], text: `${n.name} = ${n.preview ?? ""}` });
      const view = jsxSinkOf(n, fn.lang, mods, sinkRows);
      if (view) candidates.push({ sink: view, pool: n.jsxChildren ?? [], text: `<${n.funcName}>{${(n.jsxChildren ?? []).join("}{")}}` });
      for (const { sink, pool: all, text } of candidates) {
        const role = KIND_ROLE[sink.kind];
        // a URL whose origin the code writes cannot be sent elsewhere (sink_roles.ts FIXED_ORIGIN)
        const fixed = FIXED_ORIGIN[role];
        // ...or from a name the caller does not reach (`${API_BASE}/devices/${id}`, `BASE + "/x"`)
        const baseOf = (a: string) => (/^\s*`\$\{\s*([A-Za-z_$][\w$]*)[\w$.]*\s*\}\//.exec(a) ?? /^\s*([A-Za-z_$][\w$]*)[\w$.]*\s*\+\s*["'`]\//.exec(a))?.[1];
        const pool = fixed ? all.filter((a) => !fixed.test(a) && !(baseOf(a) && !m.has(baseOf(a)!))) : all;
        let hit: [string, Taint] | undefined = pool.map((a) => codeOf(a, fn.lang)).flatMap((code) => [...m.entries()].filter(([name, t]) => mentions(code, name, fn.lang) && !t.cleanedFor?.includes(role)))[0];
        // 2026-10-23: a source written in the argument itself: `redirect(request.args.get("to"))`
        if (!hit) {
          const direct = pool.find((a) => SOURCE_PATTERNS[fn.lang].some((s) => s.re.test(codeOf(a, fn.lang))) && !cleanedFor(codeOf(a, fn.lang)).includes(role) && !CLEANERS.test(codeOf(a, fn.lang)));
          const s = direct ? SOURCE_PATTERNS[fn.lang].find((x) => x.re.test(codeOf(direct, fn.lang)))! : null;
          if (direct && s) hit = ["", { what: `\`${direct.slice(0, 60)}\``, file: fn.file, line: n.line ?? null, path: [fn.name], guard: null, caller: s.caller, trust: s.trust }];
        }
        if (!hit) continue;
        const [name, t] = hit;
        const g = guardFor(key, name, t, n.line ?? null);
        const second = pool.flatMap((a) => codeOf(a, fn.lang).match(/[A-Za-z_$][\w$]*/g) ?? []).map((w) => secondOrderOf(fn, w)).find(Boolean) ?? null;
        findings.push({
          kind: sink.kind,
          role,
          ...(sink.row?.note ? { note: sink.row.note } : {}),
          ...(second ? { secondOrder: second } : {}),
          severity: g || sink.kind === "argument" ? "review" : "high",
          source: { file: t.file, line: t.line, what: t.what, ...(t.caller ? { caller: t.caller, trust: t.trust } : {}) },
          sink: { file: fn.file, nodeId: n.id, line: n.line ?? null, text: text.slice(0, 160), fn: fn.name },
          path: t.path,
          guard: g?.text ?? null,
          ...(g ? { guardKind: g.kind } : {}),
          entryPointIds: [],
        });
        break;
      }
    }
  }
  // One statement is one finding: the parser can record a line as two nodes
  // (a call and the return that wraps it).
  // A call written across lines can surface as two nodes a line apart.
  const kept: DataflowFinding[] = [];
  const unique = findings.filter((f) => {
    const callee = f.sink.text.split("(")[0];
    const dup = kept.some((k) => k.sink.file === f.sink.file && k.sink.fn === f.sink.fn && k.kind === f.kind
      && k.sink.text.split("(")[0] === callee && Math.abs((k.sink.line ?? 0) - (f.sink.line ?? 0)) <= 2);
    if (dup) return false;
    kept.push(f);
    return true;
  });
  findings.length = 0;
  findings.push(...unique);
  // Which threads walk each sink's function.
  const walkedBy = threadsWalking(env.threads ?? [], new Set(findings.map((f) => f.sink.file)));
  for (const f of findings) {
    const sinkFn = (inFile.get(f.sink.file) ?? []).find(([, v]) => v.nodes.some((x) => x.id === f.sink.nodeId))?.[1];
    f.entryPointIds = walkedBy(f.sink.file, [sinkFn?.id, f.sink.nodeId]);
  }
  // 2026-10-28: an operator's input that something less trusted runs takes that caller; none, INFO
  climbUpstream(findings, env.entryPoints ?? [], buildCrossingIndex({ files: env.files as never, entryPoints: (env.entryPoints ?? []) as never, threads: (env.threads ?? []) as never }), callerRows);
  const order = { high: 0, review: 1, info: 2 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.sink.file.localeCompare(b.sink.file) || (a.sink.line ?? 0) - (b.sink.line ?? 0));
  return { findings, sources, functionsReached: tainted.size, limits: DATAFLOW_LIMITS };
}

// The report in words lives in dataflow_format.ts; re-exported so callers keep one import.
export { formatUntrustedLines, findingsByThread, formatDataflowMd } from "./dataflow_format.ts";
