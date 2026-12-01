// M-GRAMMAR — the CHECKABLE half of a stated constraint.
//
// The hole this closes was measured twice. A human states "region changes
// page through should_notify, and no other module may call notify". A model
// reviewer reads the diff, reads the words "routed through should_notify
// then notify", and approves — while the checker says
// `notifyCallers = [telemetry/ingest.py]`. The constraint was true as prose
// and false as fact, and prose is what the reviewer had.
//
// So a constraint may now carry a STRUCTURED half beside its sentence, in
// exactly the shape M-STACK's `policy` already uses: `text` stays the human
// sentence a worker reads, `check` is what the deterministic pre-checks
// evaluate against the IR. They are never merged — a render shows both, and
// their disagreement is a signal rather than a tie to break.
//
// THE FLOOR, and it is the whole point: there are THREE verdicts, never two.
//
//     pass          the IR shows no violation, and says what it could not follow
//     violated      the IR shows a violation, and names the offenders
//     unverifiable  the IR cannot answer — which is NOT a pass
//
// A checker that silently passes what it could not check is worse than the
// prose reviewer it replaces, because it looks like proof. An unverifiable
// constraint goes to the model with its reason, exactly like any other thing
// the pre-checks cannot vouch for.
//
// Pure over injected facts: no fs, no live state, no IR walking of its own.
// The caller supplies what the project's edges already say.

import {
  checkPayloadKeys, describePayloadKeys, isPayloadKeysCheck,
  type CallSiteFact, type PayloadKeysCheck,
} from "./payload_check.ts";
import { checkAlwaysWith, checkIdScheme, checkLayer, checkSingleWriter, describeAuthority, describeLayer, isAuthorityCheck, isLayerCheck, type AlwaysWithCheck, type ArchCheckFacts, type IdSchemeCheck, type LayerCheck, type SingleWriterCheck } from "./arch_checks.ts";
import { checkTopology, describeTopologyCheck, isTopologyCheck, type TopologyCheck } from "./topology_checks.ts";
import { checkWritersOnly, describeWritersOnly, isWritersOnlyCheck, type WritersOnlyCheck, type ZoneFacts } from "./zone_rules.ts";
import { checkRunsThrough, describeRunsThrough, isRunsThroughCheck, type ExecFacts, type RunsThroughCheck } from "./runs_through.ts";
import { checkBrokerAllows, describeBrokerAllows, isBrokerAllowsCheck, type BrokerAllowsCheck, type BrokerFacts } from "./broker_allows.ts";
import { INTEGRITY_RULES, checkIntegrity, describeIntegrity, isIntegrityCheck, type IntegrityCheck, type IntegrityFacts } from "./integrity_checks.ts";
import { DATA_RULES, checkData, describeData, isDataCheck, type DataCheck, type DataFacts } from "./data_checks.ts";
import { pathAllowed, describeAllowList } from "../shared/path_match.ts";
import { callReaches, resolveTarget, type TargetFacts } from "./check_targets.ts";
import { checkImportOnly, describeImportOnly, isImportOnlyCheck, type ImportOnlyCheck } from "./import_only.ts";
import { passed, violated, type NonEmpty, type RuleResult } from "./check_result.ts";
import type { FileCoverage } from "./read_status.ts";
import { functionCalls } from "./call_query.ts";
import { gapReason, unreadGap } from "./check_coverage.ts";

/** What a human can say that the IR can check.
 *
 *  `calls-through` is its OWN predicate, and a first cut got it wrong in a
 *  way worth recording: I read "every call to A goes through B" as "every
 *  caller of A IS B", which flagged the fleet example's compliant code —
 *  `evaluate` does `if should_notify(...): notify(...)`, so the caller is
 *  `evaluate` and the guard is `should_notify`. Running the check against
 *  real code before shipping it is what caught that, and a FALSE VIOLATION
 *  is worse than a false pass here: it rejects correct work.
 *
 *  The honest reading, and the one people mean: every function that calls
 *  `target` ALSO calls `through`. Its limit is stated wherever it renders —
 *  it does not prove the call to `through` GUARDS the call to `target`, only
 *  that the function does both. Order and control flow are not checked. */
export type ConstraintCheck =
  | { rule: "callers-only"; target: string; files?: string[]; functions?: string[]; allowTests?: boolean }
  /** import_only.ts: `runsIn`, `scope`, `symbols` */
  | ImportOnlyCheck
  | { rule: "calls-through"; target: string; through: string }
  | PayloadKeysCheck
  | LayerCheck
  | SingleWriterCheck
  | AlwaysWithCheck
  | IdSchemeCheck
  | TopologyCheck
  | WritersOnlyCheck
  | RunsThroughCheck
  | BrokerAllowsCheck
  | IntegrityCheck
  | DataCheck;

export const CHECK_RULES = ["callers-only", "import-only", "calls-through", "payload-keys", "layer", "single-writer", "always-with", "id-scheme", "writer-subset", "no-write", "writers-only", "runs-through", "broker-allows", "precedes", "command", "role-only", "env-declared", "append-only", "generated-by", "schema-conforms", "refs-resolve", "unique", "field-writers"] as const;

/** One resolved call, as the linker recorded it. */
export interface ReferenceFact {
  /** File the CALL is written in. */
  fromFile: string;
  /** The calling node's id (its enclosing function is its id prefix). */
  fromNodeId: string;
  /** File the callee is defined in, when the linker resolved cross-file. */
  toFile: string | null;
  /** The callee's bare name (`notify`), from its node id or qualified target. */
  toName: string;
}

/** A call the IR could NOT resolve, and therefore could be anything. */
export interface UnresolvedFact {
  file: string;
  label: string;
}

/** 2026-09-30 — a call the linker did not resolve into the project, with
 *  where it is written: what a check on an EXTERNAL API reads. */
export interface ExternalCallFact {
  file: string;
  label: string;
  nodeId: string;
  /** RC4 — the call's full dotted name through its file's imports, when it differs from `label` */
  full?: string;
}

export interface CheckFacts extends ArchCheckFacts, TargetFacts, ZoneFacts, ExecFacts, BrokerFacts, DataFacts, Pick<IntegrityFacts, "toolRoles" | "readText" | "changedFiles" | "headText"> {
  references: ReferenceFact[];
  /** file -> the tool names imported there (the stack index's view). */
  importsByFile: Record<string, string[]>;
  /** 2026-10-28: where each file runs (runs_in.ts), for an import-only rule
   *  scoped to it. Optional: without it such a rule is unverifiable. */
  runsIn?: Record<string, "browser" | "server" | "both">;
  /** 2026-11-04 (h002): the files VibeGraph did not fully read. Absent = not
   *  known. No verb reads it yet; the evaluator's gate does (check_coverage.ts). */
  coverage?: FileCoverage;
  /** 2026-10-29: the line a file imports a tool on, so a violation says where */
  importLineOf?: (file: string, tool: string) => number | null;
  /** Every name the IR knows as a DEFINITION, so "no such target" is
   *  detectable rather than silently vacuous. */
  definedNames: string[];
  /** Dynamic / unresolved calls. A hidden caller can only hide here. */
  unresolved: UnresolvedFact[];
  /** Every call site with the keys its arguments spell (`payload-keys`).
   *  Optional: a builder that does not supply it makes that verb
   *  unverifiable, never a pass. */
  callSites?: CallSiteFact[];
  /** 2026-09-30 — external call sites. A target spelled with a receiver
   *  (`ledgerbox.get_blob`: exactly that call) or as `*.get_blob` (that method
   *  on any receiver) is a call into ANOTHER library, found here; a bare name
   *  stays a project function, exactly as before. Optional: a builder without
   *  it makes such a target unverifiable, never a pass. */
  externalCalls?: ExternalCallFact[];
}

/** The contract every verb here returns (check_result.ts): a pass says what it
 *  did not verify, a violation its offenders (`file:node`, so a reject is
 *  actionable) and their basis. */
export type CheckResult = RuleResult;

/** Which function each call to `target` is written in, with its file. */
/** Does this target name an external API call? (`lib.fn` or `*.fn`) */
export function isExternalTarget(target: string): boolean {
  return target.startsWith("*.") || (target.includes(".") && !target.includes("/"));
}

function externalMatches(target: string, label: string, full?: string): boolean {
  if (full && full !== label && externalMatches(target, full)) return true;
  if (target.startsWith("*.")) {
    const m = target.slice(2);
    return label === m || label.endsWith(`.${m}`);
  }
  return label === target;
}

function callersOf(facts: CheckFacts, target: string): Array<{ fn: string; file: string; nodeId: string }> {
  const out: Array<{ fn: string; file: string; nodeId: string }> = [];
  const t = resolveTarget(facts, target);
  if (t.kind === "external") {
    for (const c of facts.externalCalls ?? []) {
      if (!externalMatches(target, c.label, c.full)) continue;
      const fn = enclosingFunction(c.nodeId);
      if (fn) out.push({ fn, file: c.file, nodeId: c.nodeId });
    }
  }
  // 2026-10-07 — a call counts only when it is bound to THIS definition
  // (check_targets.ts): another file's same-named function is not it
  const def = t.kind === "project" ? t : { name: target, file: null };
  for (const r of facts.references) {
    if (!callReaches(r, def)) continue;
    const fn = enclosingFunction(r.fromNodeId);
    if (fn) out.push({ fn, file: r.fromFile, nodeId: r.fromNodeId });
  }
  return out;
}

/** The name a target's definition goes by (`tools/x.py:fn` -> fn). */
function targetName(facts: CheckFacts, target: string): string {
  const t = resolveTarget(facts, target);
  return t.kind === "project" ? t.name : target;
}

function checkCallsThrough(
  facts: CheckFacts,
  check: Extract<ConstraintCheck, { rule: "calls-through" }>,
): CheckResult {
  const { target, through } = check;
  const known = new Set(facts.definedNames);
  for (const spelled of [target, through]) {
    const t = resolveTarget(facts, spelled);
    if (t.kind === "error") return { verdict: "unverifiable", reason: `${t.reason}. NOT treated as satisfied.`, offenders: [] };
  }
  const callers = callersOf(facts, target);
  if (!known.has(targetName(facts, target)) && callers.length === 0) {
    return {
      verdict: "unverifiable",
      reason: `the IR knows no definition of \`${target}\` and no call to it. NOT treated as satisfied.`,
      offenders: [],
    };
  }
  if (!known.has(targetName(facts, through))) {
    return {
      verdict: "unverifiable",
      reason: `the IR knows no definition of \`${through}\` — the guard this constraint names `
        + "does not exist in the project as spelled. NOT treated as satisfied.",
      offenders: [],
    };
  }
  // A function satisfies the rule when it ALSO calls the guard. `through`
  // itself trivially satisfies it (a guard need not guard itself).
  const guardCallers = new Set(
    callersOf(facts, through).map((c) => `${c.file}::${c.fn}`),
  );
  const throughName = targetName(facts, through);
  // 2026-11-04 (h003): "never calls the guard" needs the guard known ABSENT. An
  // unlinked call that could be it is not known either way (call_query.ts): the
  // three calibration false positives were a guard called as a keyword
  // argument, through a re-export and through a namespace import, all unlinked.
  // No wrapper hop: the claim is about what the caller itself calls, and a
  // call into a function that calls the guard is the direct call known absent.
  const tg = resolveTarget(facts, through);
  const guardDef = tg.kind === "project" ? { name: tg.name, file: tg.file } : { name: throughName, file: null };
  const answer = (c: { fn: string; file: string }) =>
    c.fn === throughName || guardCallers.has(`${c.file}::${c.fn}`) ? "yes" : functionCalls(facts, c.file, c.fn, guardDef, 0);
  const offenders: string[] = [], unsure: string[] = [];
  for (const c of callers) {
    const a = answer(c);
    if (a === "no") offenders.push(`${c.file}:${c.nodeId}`);
    else if (a === "unknown") unsure.push(`${c.file}:${c.nodeId}`);
  }
  const hidden = hiddenCandidates(facts, targetName(facts, target));
  if (offenders.length) {
    return violated(`\`${target}\` is called from function(s) that never call \`${through}\`: ${offenders.join(", ")}.`
        + (unsure.length ? ` (${unsure.length} more caller(s) may call it through a call the linker did not resolve: not counted.)` : ""), offenders,
      "callers the linker resolved to the target, each with no call that is, or could be, the guard (call_query.ts)");
  }
  if (unsure.length) {
    return {
      verdict: "unverifiable",
      reason: `${unsure.length} function(s) calling \`${target}\` have no resolved call to \`${through}\` but an unlinked call that could be it: `
        + `${unsure.slice(0, 4).join(", ")}${unsure.length > 4 ? `, +${unsure.length - 4} more` : ""}. NOT treated as satisfied.`,
      offenders: [],
    };
  }
  if (hidden.length) {
    return {
      verdict: "unverifiable",
      reason: `every resolved caller of \`${target}\` also calls \`${through}\`, but `
        + `${hidden.length} unresolved/dynamic call(s) could be \`${target}\` `
        + `(${hidden.map((h) => `${h.file}: ${h.label}`).join("; ")}).`,
      offenders: [],
    };
  }
  return passed(`all ${callers.length} function(s) calling \`${target}\` also call \`${through}\` `
      + "(NOT checked: that the guard actually governs the call — order and control flow are outside this check)", [
    "the order of the two calls, and whether the guard governs the call",
    "a caller whose call to the target the linker did not resolve and whose label does not name it",
  ]);
}

/** Validation at the boundary: a check that arrives malformed is REFUSED,
 *  never coerced. A coerced check would evaluate something nobody stated. */
export function isConstraintCheck(v: unknown): v is ConstraintCheck {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  const strs = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === "string" && s.length > 0);
  if (c.rule === "callers-only") {
    if (typeof c.target !== "string" || !c.target) return false;
    const hasFiles = c.files !== undefined, hasFns = c.functions !== undefined;
    if (!hasFiles && !hasFns && c.allowTests !== true) return false; // "callers only … nowhere" is not a rule
    if (c.allowTests !== undefined && typeof c.allowTests !== "boolean") return false;
    return (!hasFiles || strs(c.files)) && (!hasFns || strs(c.functions));
  }
  if (c.rule === "import-only") return isImportOnlyCheck(c);
  if (c.rule === "calls-through") return typeof c.target === "string" && !!c.target
    && typeof c.through === "string" && !!c.through;
  if (c.rule === "payload-keys") return isPayloadKeysCheck(c);
  if (c.rule === "layer") return isLayerCheck(c);
  // 2026-10-02 — single-writer WITHOUT `writes` is the declared-topology form.
  if (c.rule === "writer-subset" || c.rule === "no-write" || (c.rule === "single-writer" && c.writes === undefined)) return isTopologyCheck(c);
  if (c.rule === "single-writer" || c.rule === "always-with" || c.rule === "id-scheme") return isAuthorityCheck(c);
  if (c.rule === "writers-only") return isWritersOnlyCheck(c);
  if (c.rule === "runs-through") return isRunsThroughCheck(c);
  if (c.rule === "broker-allows") return isBrokerAllowsCheck(c);
  if ((INTEGRITY_RULES as readonly unknown[]).includes(c.rule)) return isIntegrityCheck(c);
  if ((DATA_RULES as readonly unknown[]).includes(c.rule)) return isDataCheck(c);
  return false;
}

/** The enclosing function of a call node: `module/ingest.fn/x.assign` →
 *  `ingest`. Structural ids make this a slice, not a guess. */
export function enclosingFunction(nodeId: string): string | null {
  const seg = nodeId.split("/").find((s) => s.endsWith(".fn"));
  return seg ? seg.slice(0, -3) : null;
}

/** How many unresolved calls could plausibly BE the target — the honest
 *  caveat every verdict carries. A label that mentions the name is a
 *  candidate; anything else is noise we say we did not follow. */
function hiddenCandidates(facts: CheckFacts, target: string): UnresolvedFact[] {
  // An external target COUNTS its calls (callersOf); none of them is hidden.
  if (isExternalTarget(target)) return [];
  return facts.unresolved.filter((u) => u.label === target || u.label.endsWith(`.${target}`));
}

function checkCallersOnly(
  facts: CheckFacts,
  check: Extract<ConstraintCheck, { rule: "callers-only" }>,
): CheckResult {
  const { target } = check;
  const known = new Set(facts.definedNames);
  const t = resolveTarget(facts, target);
  if (t.kind === "error") return { verdict: "unverifiable", reason: `${t.reason}. NOT treated as satisfied.`, offenders: [] };
  const def = t.kind === "project" ? t : { name: target, file: null };
  const calls: ReferenceFact[] = [
    // 2026-10-07 — bound to THIS definition (check_targets.ts), not by name
    ...facts.references.filter((r) => callReaches(r, def)),
    // An external API target (`lib.fn`, `*.fn`) counts its own call sites.
    ...(t.kind === "external"
      ? (facts.externalCalls ?? []).filter((c) => externalMatches(target, c.label, c.full))
        .map((c) => ({ fromFile: c.file, fromNodeId: c.nodeId, toFile: null, toName: target }))
      : []),
  ];
  const hidden = hiddenCandidates(facts, def.name);

  if (!known.has(def.name) && calls.length === 0) {
    return {
      verdict: "unverifiable",
      reason: `the IR knows no definition of \`${target}\` and no call to it — `
        + "the constraint may be about code that does not exist yet, or about a name "
        + "this project spells differently. NOT treated as satisfied.",
      offenders: [],
    };
  }

  const allowedFns = new Set(check.functions ?? []);
  const offenders: string[] = [];
  for (const c of calls) {
    // Files: exact, a folder (trailing /) or a glob; `allowTests` adds every test file.
    const fileOk = pathAllowed(c.fromFile, check.files ?? [], { allowTests: check.allowTests });
    const fn = enclosingFunction(c.fromNodeId);
    const fnOk = allowedFns.size > 0 && !!fn && allowedFns.has(fn);
    // A caller satisfies the rule when it is inside ANY allowed place. With
    // both lists given, either alone is enough: "only alerts.py, and only
    // should_notify" is two ways of saying where, not two hurdles.
    if (fileOk || fnOk) continue;
    offenders.push(`${c.fromFile}:${c.fromNodeId}`);
  }

  const where = [
    ...(check.files?.length || check.allowTests ? [`file(s) ${describeAllowList(check.files ?? [], check.allowTests)}`] : []),
    ...(check.functions?.length ? [`function(s) ${check.functions.join(", ")}`] : []),
  ].join(" or ");
  if (offenders.length) {
    return violated(`\`${target}\` is called from outside ${where}: ${offenders.join(", ")}.`, offenders,
      "calls the linker resolved to this definition (or, for `lib.fn`, external calls spelled so)");
  }
  if (hidden.length) {
    return {
      verdict: "unverifiable",
      reason: `no RESOLVED call to \`${target}\` sits outside ${where}, but `
        + `${hidden.length} unresolved/dynamic call(s) could be it `
        + `(${hidden.map((h) => `${h.file}: ${h.label}`).join("; ")}). The IR cannot follow those.`,
      offenders: [],
    };
  }
  return passed(`all ${calls.length} resolved call(s) to \`${target}\` are inside ${where}`
      + (facts.unresolved.length
        ? ` (${facts.unresolved.length} unresolved/dynamic call(s) elsewhere in the project were not followed; none names \`${target}\`)`
        : ""), [
    "a call through an alias, or the function passed as a value and called elsewhere",
    ...(facts.unresolved.length ? [`${facts.unresolved.length} unresolved or dynamic call(s) whose label does not name the target`] : []),
  ] as unknown as NonEmpty<string>);
}

/** Evaluate one constraint's structured half against the project's facts.
 *  2026-11-04 (h004): a pass whose claim could cover a file VibeGraph did not
 *  fully read is unverifiable, here, so every path that calls this has it. */
export function checkConstraint(facts: CheckFacts, check: ConstraintCheck): CheckResult {
  const r = dispatchCheck(facts, check);
  if (r.verdict !== "pass") return r;
  const gap = unreadGap(facts, check.rule, check);
  return gap.length ? { verdict: "unverifiable", reason: gapReason(r.reason, gap), offenders: [] } : r;
}

function dispatchCheck(facts: CheckFacts, check: ConstraintCheck): CheckResult {
  switch (check.rule) {
    case "import-only": return checkImportOnly(facts, check);
    case "calls-through": return checkCallsThrough(facts, check);
    case "callers-only": return checkCallersOnly(facts, check);
    case "payload-keys": return checkPayloadKeys(facts.callSites, check);
    case "layer": return checkLayer(facts, check);
    case "single-writer": return "writes" in check ? checkSingleWriter(facts, check) : checkTopology(facts.topology, check);
    case "writer-subset": case "no-write": return checkTopology(facts.topology, check);
    case "always-with": return checkAlwaysWith(facts, check);
    case "id-scheme": return checkIdScheme(facts, check);
    case "writers-only": return checkWritersOnly(facts, check);
    case "runs-through": return checkRunsThrough(facts, check);
    case "broker-allows": return checkBrokerAllows(facts, check);
    case "precedes": case "command": case "role-only": case "env-declared": case "append-only": case "generated-by": return checkIntegrity(facts, check);
    case "schema-conforms": case "refs-resolve": case "unique": case "field-writers": return checkData(facts, check);
  }
}

/** One line per constraint, for a pre-check trail a human can read. */
export function describeCheck(check: ConstraintCheck): string {
  switch (check.rule) {
    case "callers-only": {
      const where = [
        ...(check.files?.length || check.allowTests ? [describeAllowList(check.files ?? [], check.allowTests)] : []),
        ...(check.functions?.length ? [check.functions.join(", ")] : []),
      ].join(" or ");
      return `callers of \`${check.target}\` only in ${where}`;
    }
    case "import-only":
      return describeImportOnly(check);
    case "calls-through":
      return `every call to \`${check.target}\` goes through \`${check.through}\``;
    case "payload-keys":
      return describePayloadKeys(check);
    case "layer":
      return describeLayer(check);
    case "single-writer":
      return "writes" in check ? describeAuthority(check) : describeTopologyCheck(check);
    case "always-with": case "id-scheme":
      return describeAuthority(check);
    case "writer-subset": case "no-write":
      return describeTopologyCheck(check);
    case "writers-only":
      return describeWritersOnly(check);
    case "runs-through":
      return describeRunsThrough(check);
    case "broker-allows":
      return describeBrokerAllows(check);
    case "precedes": case "command": case "role-only": case "env-declared": case "append-only": case "generated-by":
      return describeIntegrity(check);
    case "schema-conforms": case "refs-resolve": case "unique": case "field-writers":
      return describeData(check);
  }
}
