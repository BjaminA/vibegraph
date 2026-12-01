// Integrity rules the grammar could not hold (2026-10-30, a field review's
// §3.8): "every write under Z is preceded by F" (archive before edit, validate
// before write, lock before write) and "a project command holds" (a schema
// validation, a lint, a migrations check). Pure, like the rest of the
// grammar's import closure (test:quality-schemas type-checks it as a unit):
// a `command` is declared and described here and RUN only by the server
// (command_check.ts), never from a check that has no person behind it.
//
//   precedes  {before: F, writes: <path glob>, allowTests?}
//             every file write or delete whose path the code spells and the
//             glob covers is preceded by a call to F: earlier in the same
//             block (an `if`'s other arm, a loop or a `try` before it do not
//             count), or, when not, at every call of the function it is in
//             (three levels up). F's own writes, and those of the functions
//             only F calls, are F's work. A write whose path is not spelled is
//             said, never guessed.
//   command   {run: "<shell command>", when?: [<path globs>], timeout?: <s>}
//             the command's exit status is the verdict, run in the project
//             folder at the stop hook or with `check --commands`, only when a
//             file `when` names changed, and only for a rule a person stated
//             or ratified.
//
// New kinds: advice until a calibration record says they may block.

import { pathAllowed, describeAllowList, isTestFile } from "../shared/path_match.ts";
import { calleeIs, enclosingName } from "./call_args.ts";
import { JSTS_GLOBAL_TOOLS, ROLE_ORDER } from "../shared/stack_taxonomy.ts";
import { envReadsFor, toolThatReads } from "../shared/env_surface.ts";
import { passed, violated, type RuleResult } from "./check_result.ts";
import { callIs, type Answer } from "./call_query.ts";

export interface PrecedesCheck { rule: "precedes"; before: string; writes: string; allowTests?: boolean }
export interface CommandCheck { rule: "command"; run: string; when?: string[]; timeout?: number }
/** only these files use a tool of this role (every HTTP client, every database driver) */
export interface RoleOnlyCheck { rule: "role-only"; role: string; files: string[]; allowTests?: boolean }
/** every environment variable the code reads is declared in one of these files (by name) */
export interface EnvDeclaredCheck { rule: "env-declared"; in: string[]; allowTests?: boolean }
/** these files only grow (logs, ledgers, applied migrations): read on the working tree's delta */
export interface AppendOnlyCheck { rule: "append-only"; files: string[] }
/** output written only from its generator, and regenerated when its inputs change */
export interface GeneratedByCheck { rule: "generated-by"; outputs: string; by: string[]; inputs?: string[] }
export type IntegrityCheck = PrecedesCheck | CommandCheck | RoleOnlyCheck | EnvDeclaredCheck | AppendOnlyCheck | GeneratedByCheck;
export const INTEGRITY_RULES = ["precedes", "command", "role-only", "env-declared", "append-only", "generated-by"] as const;

type Result = RuleResult; // the contract: check_result.ts
interface IrNode { id: string; type?: string; parentId?: string | null; line?: number; elseLine?: number; funcName?: string; callTarget?: string; effectKind?: string; effectOp?: string; fsPath?: string }
export interface IntegrityFacts {
  irFiles?: Record<string, { nodes?: IrNode[]; envReads?: unknown[]; envComputed?: unknown[] }>;
  references?: ReadonlyArray<{ fromFile: string; fromNodeId: string; toFile: string | null; toName: string }>;
  execGraph?: { entryPoints: ReadonlyArray<{ id: string; file?: string }> };
  importsByFile?: Record<string, string[]>;
  externalCalls?: ReadonlyArray<{ file: string; label: string; nodeId: string }>;
  /** a tool (not the project's own) → its role, from the stack index */
  toolRoles?: Record<string, string>;
  /** a project file's text now; null when absent */
  readText?: (rel: string) => string | null;
  /** the delta's files, null when there is none */
  changedFiles?: () => string[] | null;
  /** a project file's text at HEAD, for a working-tree delta; null when it is new */
  headText?: (rel: string) => string | null;
}

const strs = (x: unknown) => Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === "string" && s.length > 0);
const str = (x: unknown, max = 400) => typeof x === "string" && x.trim().length > 0 && x.length <= max && !/[\r\n]/.test(x);

export function isIntegrityCheck(c: Record<string, unknown>): boolean {
  if (c.rule === "precedes") return str(c.before) && str(c.writes) && (c.allowTests === undefined || typeof c.allowTests === "boolean");
  if (c.rule === "command") {
    return str(c.run) && (c.when === undefined || strs(c.when))
      && (c.timeout === undefined || (typeof c.timeout === "number" && c.timeout > 0 && c.timeout <= 600));
  }
  const tests = c.allowTests === undefined || typeof c.allowTests === "boolean";
  if (c.rule === "role-only") return typeof c.role === "string" && (ROLE_ORDER as readonly string[]).includes(c.role) && strs(c.files) && tests;
  if (c.rule === "env-declared") return strs(c.in) && tests;
  if (c.rule === "append-only") return strs(c.files);
  if (c.rule === "generated-by") return str(c.outputs) && strs(c.by) && (c.inputs === undefined || strs(c.inputs));
  return false;
}

export function describeIntegrity(c: IntegrityCheck): string {
  const t = (c as { allowTests?: boolean }).allowTests ? " (test files exempt)" : "";
  switch (c.rule) {
    case "precedes": return `every write under \`${c.writes}\` is preceded by \`${c.before}\`${t}`;
    case "command": return `the command \`${c.run}\` exits 0${c.when?.length ? ` when ${describeAllowList(c.when)} change` : ""}`;
    case "role-only": return `only ${describeAllowList(c.files, c.allowTests)} use a tool of role ${c.role}`;
    case "env-declared": return `every environment variable read is declared in ${c.in.join(", ")}${t}`;
    case "append-only": return `${describeAllowList(c.files)} only grow`;
    case "generated-by": return `\`${c.outputs}\` is written only by ${c.by.join(", ")}${c.inputs?.length ? ` and regenerated when ${c.inputs.join(", ")} change` : ""}`;
  }
}

export function checkIntegrity(facts: IntegrityFacts, c: IntegrityCheck): Result {
  switch (c.rule) {
    case "command": return { verdict: "unverifiable", reason: `\`${c.run}\` is run at the stop hook, or with \`check --commands\`, not here. NOT treated as satisfied.`, offenders: [] };
    case "precedes": return checkPrecedes(facts, c);
    case "role-only": return checkRoleOnly(facts, c);
    case "env-declared": return checkEnvDeclared(facts, c);
    case "append-only": return checkAppendOnly(facts, c);
    case "generated-by": return checkGeneratedBy(facts, c);
  }
}

const NOT_SATISFIED = "NOT treated as satisfied.";
const listed = (xs: string[]) => `${xs.slice(0, 4).join(", ")}${xs.length > 4 ? ` +${xs.length - 4}` : ""}`;

// ── role-only ────────────────────────────────────────────────────────

function checkRoleOnly(f: IntegrityFacts, c: RoleOnlyCheck): Result {
  if (!f.importsByFile || !f.toolRoles) return { verdict: "unverifiable", reason: `the tools each file uses, with their roles, were not supplied. ${NOT_SATISFIED}`, offenders: [] };
  const tools = new Set(Object.entries(f.toolRoles).filter(([, r]) => r === c.role).map(([t]) => t));
  // a language global with the role, called with no import (`fetch`)
  const globals = new Set(Object.entries(JSTS_GLOBAL_TOOLS).filter(([, r]) => r === c.role).map(([g]) => g));
  const allowed = (file: string) => pathAllowed(file, c.files, { allowTests: c.allowTests });
  const offenders: string[] = [];
  for (const [file, used] of Object.entries(f.importsByFile)) {
    if (allowed(file)) continue;
    for (const t of used) if (tools.has(t)) offenders.push(`${file} uses ${t}`);
  }
  for (const x of f.externalCalls ?? []) {
    if (globals.has(x.label.split(/[.(]/)[0]) && !allowed(x.file)) offenders.push(`${x.file}:${x.nodeId} calls ${x.label}`);
  }
  const said = describeIntegrity(c);
  if (offenders.length) return violated(`${said}: ${offenders.length} outside: ${listed(offenders)}`, offenders, "import statements, and the role the stack index gives each tool");
  // 2026-11-04 (the verdict audit): no tool known to have the role, while some tool's role is unknown, is no evidence
  const unknownRole = Object.values(f.toolRoles).filter((r) => r === "unknown").length;
  if (!tools.size && !globals.size && unknownRole) {
    return { verdict: "unverifiable", reason: `${said}: no tool in this project is known to have the role \`${c.role}\`, and ${unknownRole} tool(s) have no known role, so any of them could. ${NOT_SATISFIED}`, offenders: [] };
  }
  return passed(tools.size || globals.size ? `${said}: ${[...tools, ...globals].join(", ")} only there` : `${said}: no file uses a tool of that role (every tool's role is known)`, ["a tool of that role used with no import (a command line)", "a tool whose role no table assigns, when some tool does have the role"]);
}

// ── env-declared ─────────────────────────────────────────────────────

/** `.env` and its local variants hold values, so they are never read (a
 *  declaration file is `.env.example`, a compose file, a manifest). */
const isSecretsFile = (p: string) => { const b = p.split("/").pop() ?? ""; return /^\.env(\..+)?$/.test(b) && !/\.(example|sample|template|dist|defaults)$/.test(b); };

/** Names a declaration file spells: `KEY=`, `export KEY=`, `KEY:`, `"KEY":`, `- KEY`. Never their values. */
export function declaredNames(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/^\s*(?:export\s+)?["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*[=:]/gm)) out.add(m[1]);
  for (const m of text.matchAll(/^\s*-\s*["']?([A-Za-z_][A-Za-z0-9_]*)(?:=|["']?\s*$)/gm)) out.add(m[1]);
  return out;
}

function checkEnvDeclared(f: IntegrityFacts, c: EnvDeclaredCheck): Result {
  if (!f.irFiles || !f.readText) return { verdict: "unverifiable", reason: `the code's reads or the declaration files were not supplied. ${NOT_SATISFIED}`, offenders: [] };
  const secrets = c.in.filter(isSecretsFile);
  if (secrets.length) return { verdict: "unverifiable", reason: `${secrets.join(", ")} holds values, so it is never read; declare the names in a file such as .env.example. ${NOT_SATISFIED}`, offenders: [] };
  const declared = new Set<string>();
  const found = c.in.filter((p) => { const t = f.readText!(p); if (t === null) return false; for (const n of declaredNames(t)) declared.add(n); return true; });
  if (!found.length) return { verdict: "unverifiable", reason: `none of ${c.in.join(", ")} exists. ${NOT_SATISFIED}`, offenders: [] };
  const offenders: string[] = [];
  const seen = new Set<string>();
  let reads = 0, computed = 0;
  for (const [file, ir] of Object.entries(f.irFiles)) {
    if (c.allowTests && isTestFile(file)) continue;
    computed += Array.isArray(ir.envComputed) ? ir.envComputed.length : 0;
    for (const r of envReadsFor(file, ir as never)) {
      reads++;
      // a name a library reads for itself (AWS_REGION, PYTHONPATH) is not the project's configuration
      if (declared.has(r.name) || toolThatReads(r.name) || seen.has(`${file}|${r.name}`)) continue;
      seen.add(`${file}|${r.name}`);
      offenders.push(`${file}:${r.line} reads ${r.name}`);
    }
  }
  const said = describeIntegrity(c);
  if (offenders.length) return violated(`${said}: ${offenders.length} read(s) of a name declared nowhere: ${listed(offenders)}`, offenders, "environment reads the parser recorded, by name");
  // 2026-11-04 (the verdict audit): a read whose name is computed at run time can read a name declared nowhere
  if (computed) return { verdict: "unverifiable", reason: `${said}: ${reads} read(s) by name, each declared, but ${computed} read(s) whose name is computed at run time could be of a name declared nowhere. ${NOT_SATISFIED}`, offenders: [] };
  return passed(`${said}: ${reads} read(s), each declared (${found.join(", ")})`, ["a name a library reads for itself", "a read in a file outside the analysed project"]);
}

// ── append-only, generated-by: on the delta ──────────────────────────

const NEEDS_DELTA = "it reads the working tree's changes against HEAD: `check --uncommitted` (the hooks do)";

function checkAppendOnly(f: IntegrityFacts, c: AppendOnlyCheck): Result {
  const changed = f.changedFiles?.() ?? null;
  if (!changed || !f.headText || !f.readText) return { verdict: "unverifiable", reason: `${describeIntegrity(c)}: ${NEEDS_DELTA}. ${NOT_SATISFIED}`, offenders: [] };
  const mine = changed.filter((x) => pathAllowed(x, c.files));
  const offenders: string[] = [];
  for (const x of mine) {
    const before = f.headText(x);
    if (before === null) continue; // new: it can only have grown
    const after = f.readText(x);
    if (after === null) offenders.push(`${x} (deleted)`);
    else if (!after.startsWith(before)) offenders.push(`${x} (changed above its end)`);
  }
  const said = describeIntegrity(c);
  if (offenders.length) return violated(`${said}: ${listed(offenders)}`, offenders, "the working tree's change set against HEAD");
  return passed(mine.length ? `${said}: ${mine.length} changed file(s), each only grew` : `${said}: none of them changed`, ["a change committed before HEAD: only the working tree's change set is read"]);
}

function checkGeneratedBy(f: IntegrityFacts, c: GeneratedByCheck): Result {
  if (!f.irFiles) return { verdict: "unverifiable", reason: `no IR was supplied. ${NOT_SATISFIED}`, offenders: [] };
  const offenders: string[] = [];
  let writes = 0, unspelledElsewhere = 0;
  for (const [file, ir] of Object.entries(f.irFiles)) {
    for (const n of ir.nodes ?? []) {
      if (n.effectKind !== "fs" || (n.effectOp !== "write" && n.effectOp !== "delete")) continue;
      const where = writePath(file, n.fsPath);
      // 2026-11-04 (the verdict audit): a write with no spelled path outside the generator could be to the outputs
      if (!where) { if (!pathAllowed(file, c.by)) unspelledElsewhere++; continue; }
      if (!covered(c.outputs, where.path)) continue;
      writes++;
      if (!pathAllowed(file, c.by)) offenders.push(`${file}:${n.id} writes ${where.path}`);
    }
  }
  const changed = f.changedFiles?.() ?? null;
  if (changed) {
    const inputs = c.inputs?.length ? changed.filter((x) => pathAllowed(x, c.inputs!)) : [];
    const outputs = changed.filter((x) => covered(c.outputs, x));
    const generator = changed.filter((x) => pathAllowed(x, c.by));
    if (inputs.length && !outputs.length) offenders.push(`${inputs[0]} changed and \`${c.outputs}\` was not regenerated`);
    if (outputs.length && !inputs.length && !generator.length) offenders.push(`${outputs[0]} changed with no change to its inputs or generator`);
  }
  const said = describeIntegrity(c);
  if (offenders.length) return violated(`${said}: ${listed(offenders)}`, offenders, "write calls whose path the code spells, and the change set");
  // both halves, or no pass: who writes the outputs, and that they move with their inputs
  if (unspelledElsewhere) return { verdict: "unverifiable", reason: `${said}: ${unspelledElsewhere} write(s) outside the generator have a path the code does not spell, and could be to \`${c.outputs}\`. ${NOT_SATISFIED}`, offenders: [] };
  if (!changed) return { verdict: "unverifiable", reason: `${said}: ${writes} write(s) the code spells, each from the generator; whether the outputs move with their inputs needs a change set: ${NEEDS_DELTA}. ${NOT_SATISFIED}`, offenders: [] };
  return passed(`${said}: ${writes ? `${writes} write(s) the code spells, each from the generator` : "no file outside the generator writes there"}; ${changed.length} changed file(s) compared`, ["a write inside the generator to a path built at run time"]);
}

// ── where a write goes ───────────────────────────────────────────────

/** A write's path, project-relative, `*` where the code computes a part
 *  (`<file>/../data/{slug}.json` from tools/x.py → `data/*.json`); null when
 *  it is outside the project or not spelled. `base` says where it starts. */
export function writePath(file: string, fsPath: string | undefined): { path: string; base: "file" | "cwd" | "computed" } | null {
  if (!fsPath || fsPath.startsWith("<home>") || fsPath.startsWith("/")) return null;
  let parts: string[];
  let rest: string;
  let base: "file" | "cwd" | "computed";
  if (fsPath.startsWith("<file>")) {
    // a path under the file itself is a step the pass did not follow, not a path
    if (!/^\/\.\.(\/|$)/.test(fsPath.slice(6))) return null;
    base = "file"; parts = file.split("/"); rest = fsPath.slice(6);
  }
  else if (fsPath.startsWith("<cwd>")) { base = "cwd"; parts = []; rest = fsPath.slice(5); }
  else if (fsPath.startsWith("{")) { base = "computed"; parts = []; rest = fsPath.replace(/^\{[^}]*\}/, ""); }
  else { base = "cwd"; parts = []; rest = `/${fsPath}`; }
  for (const seg of rest.split("/").filter(Boolean)) {
    if (seg === "..") { if (!parts.length) return null; parts.pop(); }
    else if (seg !== ".") parts.push(seg.replace(/\{[^}]*\}/g, "*"));
  }
  return { path: parts.join("/"), base };
}

const covered = (glob: string, path: string) => pathAllowed(path.replace(/\*/g, "x"), [glob]);

// ── precedes ─────────────────────────────────────────────────────────

const BLOCK = /^(function_def|class_def|comprehension)$|_(stmt|loop|block|handler)$/;
const calleeOf = (n: IrNode) => n.funcName ?? n.callTarget ?? "";
const fnIdOf = (id: string) => { const m = /^(.*\.fn)(?:\/|$)/.exec(id); return m ? m[1] : null; };

function checkPrecedes(facts: IntegrityFacts, c: PrecedesCheck): Result {
  if (!facts.irFiles) return { verdict: "unverifiable", reason: "no IR was supplied to this check. NOT treated as satisfied.", offenders: [] };
  const byFile = new Map<string, Map<string, IrNode>>();
  const nodesOf = (f: string) => {
    let m = byFile.get(f);
    if (!m) { m = new Map((facts.irFiles![f]?.nodes ?? []).map((n) => [n.id, n])); byFile.set(f, m); }
    return m;
  };
  const blocks = (f: string, id: string): string[] => {
    const by = nodesOf(f);
    const out: string[] = [];
    for (let p = by.get(id)?.parentId; p; p = by.get(p)?.parentId) if (BLOCK.test(by.get(p)?.type ?? "")) out.unshift(p);
    return out;
  };
  // a call to `before` earlier in the same block, or a block around this one.
  // 2026-11-04 (h003): "yes" spelled, "unknown" when such a call could be it
  // (unlinked with a label that names it, or into a function that calls it:
  // call_query.ts), "no" when no call there could be
  const dominated = (f: string, at: IrNode): Answer => {
    const fn = fnIdOf(at.id);
    const mine = blocks(f, at.id);
    let could = false;
    for (const n of nodesOf(f).values()) {
      if (n === at || fnIdOf(n.id) !== fn || (n.line ?? 0) >= (at.line ?? 0) || !calleeOf(n)) continue;
      const theirs = blocks(f, n.id);
      if (theirs.length > mine.length || theirs.some((b, i) => mine[i] !== b)) continue;
      const inner = nodesOf(f).get(theirs[theirs.length - 1] ?? "");
      if (inner?.type === "if_stmt" && inner.elseLine && ((n.line ?? 0) < inner.elseLine) !== ((at.line ?? 0) < inner.elseLine)) continue;
      const a = callIs(facts, f, n.id, calleeOf(n), calleeIs(calleeOf(n), [c.before]), c.before);
      if (a === "yes") return "yes";
      if (a === "unknown") could = true;
    }
    return could ? "unknown" : "no";
  };
  const entries = new Set((facts.execGraph?.entryPoints ?? []).map((e) => e.id));
  // "yes" | "no" (an entry point, or a caller that does not) | "unknown" (no caller is known)
  const holds = (f: string, at: IrNode, depth: number): Answer => {
    const name = enclosingName(at.id);
    if (name === "module" ? false : calleeIs(name, [c.before]) || name.split(".").pop() === c.before.split(".").pop()) return "yes";
    const here = dominated(f, at);
    if (here === "yes") return "yes";
    const fromCallers = callersHold(f, name, depth);
    // a call here that may be it settles nothing, unless every caller already holds
    return here === "unknown" && fromCallers !== "yes" ? "unknown" : fromCallers;
  };
  const callersHold = (f: string, name: string, depth: number): Answer => {
    if (name === "module" || entries.has(`${f}:${name}`)) return "no";
    if (depth >= 3) return "unknown";
    const bare = name.split(".").pop()!;
    const sites: Array<{ file: string; node: IrNode }> = [];
    for (const r of facts.references ?? []) {
      if (r.toName !== bare || (r.toFile ?? r.fromFile) !== f) continue;
      const node = nodesOf(r.fromFile).get(r.fromNodeId);
      if (node) sites.push({ file: r.fromFile, node });
    }
    for (const n of nodesOf(f).values()) if (calleeOf(n) === bare && !sites.some((s) => s.file === f && s.node.id === n.id)) sites.push({ file: f, node: n });
    if (!sites.length) return "unknown";
    const verdicts = sites.map((s) => holds(s.file, s.node, depth + 1));
    return verdicts.includes("no") ? "no" : verdicts.includes("unknown") ? "unknown" : "yes";
  };

  const offenders: string[] = [];
  let checked = 0, computedBase = 0;
  const unknown: string[] = [];
  let unspelled = 0;
  for (const [f, ir] of Object.entries(facts.irFiles)) {
    if (c.allowTests && isTestFile(f)) continue;
    for (const n of ir.nodes ?? []) {
      if (n.effectKind !== "fs" || (n.effectOp !== "write" && n.effectOp !== "delete")) continue;
      const where = writePath(f, n.fsPath);
      if (!where) { unspelled++; continue; }
      if (!covered(c.writes, where.path)) continue;
      checked++;
      if (where.base === "computed") computedBase++;
      const h = holds(f, n, 0);
      if (h === "no") offenders.push(`${f}:${n.id}`);
      else if (h === "unknown") unknown.push(`${f}:${n.id}`);
    }
  }
  const said = `${describeIntegrity(c)}`;
  const limits = [
    unspelled ? `${unspelled} file write(s) whose path the code does not spell were not followed` : "",
    computedBase ? `${computedBase} start(s) from a folder the code computes, read as the project root` : "",
    unknown.length ? `${unknown.length} not decided (${unknown.slice(0, 2).join(", ")})` : "",
  ].filter(Boolean).join("; ");
  if (offenders.length) return violated(`${said}: ${offenders.length} write(s) without it first: ${offenders.slice(0, 4).join(", ")}${offenders.length > 4 ? ` +${offenders.length - 4}` : ""}${limits ? ` (${limits})` : ""}`, offenders, "calls to the guard matched by spelling, in the same block or at every known call of the function, where no call before the write could be it (an unlinked call that names it, or a call into a function that calls it, is not counted)");
  if (!checked) return { verdict: "unverifiable", reason: `no file write the code spells is under \`${c.writes}\`${unspelled ? ` (${unspelled} write(s) whose path is not spelled)` : ""}. NOT treated as satisfied.`, offenders: [] };
  // 2026-11-04 (the verdict audit): a write under the glob that could not be decided, or one
  // whose path is not spelled and so could be under it, leaves the claim open
  if (unknown.length) return { verdict: "unverifiable", reason: `${said}: ${unknown.length} of the ${checked} write(s) cannot be decided (${unknown.slice(0, 2).join(", ")}): no known caller reaches them, or a call before them may be it (unlinked, naming it, or into a function that calls it), so whether it runs first cannot be told${limits ? `; ${limits}` : ""}. NOT treated as satisfied.`, offenders: [] };
  if (unspelled) return { verdict: "unverifiable", reason: `${said}: ${checked} write(s), each after it, but ${unspelled} write(s) whose path the code does not spell could be under \`${c.writes}\`. NOT treated as satisfied.`, offenders: [] };
  return passed(`${said}: ${checked} write(s), each after it${limits ? `; ${limits}` : ""}`, ["an exception thrown between the call and the write", "a call of the function from code the IR does not hold"]);
}

// ── import-only, scope: function ─────────────────────────────────────

/** Does this file import `tool` at module level (not inside a function)? */
export function importsAtModuleLevel(ir: { nodes?: Array<{ id: string; type?: string; module?: string; names?: string[] }> } | undefined, tool: string): boolean {
  const named = (spec: string) => { const s = spec.split(" as ")[0].trim(); return s === tool || s.startsWith(`${tool}.`) || s.startsWith(`${tool}/`); };
  return (ir?.nodes ?? []).some((n) => (n.type === "import" || n.type === "import_from") && !/\.fn\//.test(n.id)
    && (n.type === "import_from" ? named(n.module ?? "") : (n.names ?? []).some(named)));
}
