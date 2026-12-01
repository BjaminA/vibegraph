// Every stated rule's checkable half, evaluated over one envelope (2026-10-05,
// moved out of scripts/cli/check.mjs). ONE function for `vibegraph-knowledge
// check`, the hooks and the GUI's Rules panel, so a verdict on screen is the
// verdict the command prints — the brief's acceptance test 2.
//
// THREE verdicts, never two (M-GRAMMAR): `unverifiable` is not a pass. The
// three M-GRAMMAR verbs run once over the whole project; a Run 1 verb runs
// per thread the rule routes to and the verdicts are joined (violated on any
// thread is violated); a `files`-scoped verb reads the files the rule is
// stated for; a stack policy's own forbid / replace-with is derived; a claim
// (RC1, rule_claims.ts) is decided again over the code as it is now.

import { buildStackIndex, type StackIndex } from "./stack.ts";
import { buildQualityFacts, scopedFacts } from "./quality/facts.ts";
import { archModelForChecks } from "./check_arch_model.ts";
import { newRegistry, isRun1Check, describeRun1Check } from "./quality/verbs/index.ts";
import { checkConstraint, describeCheck, isConstraintCheck } from "./constraint_grammar.ts";
import { isClassification, routeConstraints, statedScopeFiles, type Constraint } from "./constraint_store.ts";
import { derivedPolicyClauses, checkPolicyClause, describePolicyClause } from "./policy_check.ts";
import { isClaimCheck, claimInWords } from "../shared/rule_claim_types.ts";
import { checkClaim, claimFactsFromEnvelope, type ClaimFacts } from "./rule_claims.ts";
import { trivialCheck } from "./funnel_checks.ts";
import { applyWaivers, type Waived } from "./rule_waivers.ts";
import { runCommandCheck } from "./command_check.ts";
import type { CommandCheck } from "./integrity_checks.ts";

export type RuleVerdict = "pass" | "violated" | "unverifiable";
const VERDICT_RANK: Record<RuleVerdict, number> = { violated: 2, unverifiable: 1, pass: 0 };

export interface RuleCheckRow {
  id: string; kind: string; source: string; rule: string; described: string;
  /** 2026-11-11: the agent's ratification in autonomous mode (constraint_store.ts rulesMayBlock) */
  ratified?: { by: "agent"; via: "autonomous"; at: string };
  verdict: RuleVerdict; reason: string; offenders: string[]; notFollowed: string[];
  /** a Run 1 verb: each routed thread's own verdict */
  threads: Array<{ entryPointId: string | null; verdict: RuleVerdict; reason: string; offenders: string[]; notFollowed: string[] }>;
  gates?: boolean;
  /** RC4 — the check passes whatever bypasses the funnel it is about: said, never counted as enforcement */
  trivial?: string;
  /** sites a person waived whose pinning test still holds: out of `offenders` */
  waived?: Waived[];
}

export interface RuleCheckReport {
  results: RuleCheckRow[];
  /** rules with no checkable half: prose only */
  unchecked: string[];
  summary: { checked: number; violated: number; unverifiable: number; pass: number };
  /** each rule id → the threads it routes to */
  routed: Record<string, string[]>;
}

interface EnvelopeLike {
  files: Record<string, unknown>; threads: Array<{ entryPointId?: string | null; filesReached?: string[]; seed: { file: string }; slim?: boolean }>;
  entryPoints?: unknown[];
}
const CLAIM_VERDICT: Record<string, RuleVerdict> = { verified: "pass", contradicted: "violated", unverifiable: "unverifiable" };

function joinVerdicts(per: RuleCheckRow["threads"]): Pick<RuleCheckRow, "verdict" | "reason" | "offenders" | "notFollowed"> {
  const worst = per.reduce<RuleVerdict>((w, p) => (VERDICT_RANK[p.verdict] > VERDICT_RANK[w] ? p.verdict : w), "pass");
  const lead = per.find((p) => p.verdict === worst)!;
  const offenders = [...new Set(per.flatMap((p) => p.offenders ?? []))].sort();
  const notFollowed = [...new Set(per.flatMap((p) => p.notFollowed ?? []))];
  const n = per.filter((p) => p.verdict === worst).length;
  const reason = per.length > 1 ? `${lead.reason} (${worst} on ${n} of ${per.length} routed thread${per.length === 1 ? "" : "s"})` : lead.reason;
  return { verdict: worst, reason, offenders, notFollowed };
}

/** What a pass did not verify (check_result.ts): every stated-rule verb now says it. */
const skipped = (r: { verdict: string; notFollowed?: readonly string[] }): string[] => (r.verdict === "pass" ? [...(r.notFollowed ?? [])] : []);

const offenderText = (o: unknown): string =>
  typeof o === "string" ? o : `${(o as { file?: string }).file ?? ""}:${(o as { node?: string }).node ?? ""}`;

export function checkStatedRules(opts: {
  envelope: EnvelopeLike; root: string; constraints: Constraint[];
  commit?: string; runDelta?: unknown; stack?: unknown;
  /** run `command` checks (the stop hook, `check --commands`); `changed` = the
   *  files that changed, null when not known (then every command runs) */
  commands?: { changed: readonly string[] | null };
  /** files that failed to parse (loadEnvelope's parseErrors): with the IR's
   *  own `degraded`, what a pass could not see (check_coverage.ts) */
  parseErrors?: Record<string, unknown> | null;
}): RuleCheckReport {
  const { envelope: env, root, constraints, commit, runDelta } = opts;
  const stack = (opts.stack ?? buildStackIndex(env as never, root)) as { byThread: Record<string, unknown[]> };
  const registry = newRegistry();
  // the map, for broker-allows: built once, only when such a rule asks
  let archMemo: ReturnType<ReturnType<typeof archModelForChecks>> | undefined;
  const archModel = (s: StackIndex) => (archMemo === undefined ? (archMemo = archModelForChecks(env, root)(s)) : archMemo);
  const base = { envelope: env as never, root, commit: commit ?? "working-tree", stack: stack as never, runDelta: (runDelta ?? null) as never, archModel, parseErrors: opts.parseErrors };
  // 2026-11-04 (h005): a pass over a file not fully read is unverifiable in the
  // verbs' own dispatch (check_coverage.ts, h004), on every path; the facts
  // carry the parse failures this caller knows (base.parseErrors).
  const projectFacts = buildQualityFacts(base);
  const factsFor = (ep: string) => scopedFacts(projectFacts, { entryPointId: ep });
  const threads = env.threads.filter((t) => t.entryPointId).map((t) => ({
    entryPointId: t.entryPointId as string,
    filesReached: t.filesReached ?? [t.seed.file],
    stack: (stack.byThread[t.entryPointId as string] ?? []) as never,
  }));
  // 2026-11-20 (h021): a test thread extracted as its reach only holds no
  // containers, calls or boundaries. A check run on it would find nothing and
  // pass on nothing, so it is never run there: a pass says how many it left out.
  const slimThreads = new Set(env.threads.filter((t) => t.slim && t.entryPointId).map((t) => t.entryPointId as string));

  // claim facts (the crossing index included) are built once, and only when a rule carries a claim
  let claimFacts: ClaimFacts | null = null;
  const claimFactsNow = () => (claimFacts ??= claimFactsFromEnvelope(env, stack as never));

  const clausesOf = (c: Constraint) => [...(c.checks ?? []), ...(c.check ? [c.check] : [])] as unknown[];
  const results: RuleCheckRow[] = [];
  const unchecked: string[] = [];
  const routed: Record<string, string[]> = {};
  for (const c of constraints) {
    if (isClassification(c)) continue; // files a tool, decides nothing: neither checked nor "prose only"
    routed[c.id] = threads.filter((t) => routeConstraints([c], t as never).length > 0).map((t) => t.entryPointId);
    const clauses = clausesOf(c);
    const policyClauses = derivedPolicyClauses(c as never, env.files as never);
    for (const pc of policyClauses) {
      const r = checkPolicyClause(projectFacts, pc);
      results.push({
        id: c.id, kind: c.kind, source: c.source, ...(c.ratified ? { ratified: c.ratified } : {}), rule: "stack-policy", threads: [], described: describePolicyClause(pc),
        verdict: r.verdict, reason: r.reason, offenders: r.offenders.map(offenderText), notFollowed: skipped(r),
        // A stated policy is a person's decision, and the work-run stack
        // pre-check already rejects on it — so it gates here too.
        gates: true,
      });
    }
    if (!clauses.length) { if (!policyClauses.length) unchecked.push(c.id); continue; }
    for (const clause of clauses) {
      const row = { id: c.id, kind: c.kind, source: c.source, ...(c.ratified ? { ratified: c.ratified } : {}), rule: String((clause as { rule?: string })?.rule ?? "?"), threads: [] as RuleCheckRow["threads"] };
      if (opts.commands && (clause as { rule?: string })?.rule === "command" && isConstraintCheck(clause)) {
        // 2026-10-30: run only where the caller asked (command_check.ts)
        const r = runCommandCheck(root, clause as CommandCheck, c, opts.commands.changed);
        // its exit status is a fact a person chose to rest on, so it gates (as a stated policy does)
        results.push({ ...row, described: describeCheck(clause), verdict: r.verdict, reason: r.reason, offenders: [...r.offenders], notFollowed: skipped(r), gates: true });
      } else if (isConstraintCheck(clause)) {
        const r = checkConstraint(projectFacts, clause);
        const trivial = trivialCheck(clause, stack as never);
        results.push({ ...row, described: describeCheck(clause), verdict: r.verdict, reason: r.reason, offenders: r.offenders.map(offenderText), notFollowed: skipped(r), ...(trivial ? { trivial } : {}) });
      } else if (isRun1Check(clause) && (clause as { scope?: string }).scope === "files") {
        const scopeFiles = statedScopeFiles(c, Object.keys(env.files));
        const r = registry.run(scopeFiles.length ? scopedFacts(projectFacts, { scopeFiles }) : projectFacts, clause);
        results.push({ ...row, described: describeRun1Check(clause), verdict: r.verdict, reason: r.reason, offenders: (r.offenders ?? []).map(offenderText), notFollowed: [...((r as { notFollowed?: string[] }).notFollowed ?? [])] });
      } else if (isRun1Check(clause)) {
        const full = routed[c.id].filter((ep) => !slimThreads.has(ep));
        const left = routed[c.id].length - full.length;
        if (left && !full.length) {
          results.push({ ...row, described: describeRun1Check(clause), verdict: "unverifiable", offenders: [], notFollowed: [],
            reason: `every thread this rule routes to (${left}) is a test thread kept as its reach only (VG_TEST_THREADS=full keeps tests whole), so there is nothing to check it on. NOT treated as satisfied.` });
          continue;
        }
        const eps = full.length ? full : [null];
        const per = eps.map((ep) => {
          const r = registry.run(ep ? factsFor(ep) : projectFacts, clause);
          return { entryPointId: ep, verdict: r.verdict as RuleVerdict, reason: r.reason, offenders: (r.offenders ?? []).map(offenderText), notFollowed: [...((r as { notFollowed?: string[] }).notFollowed ?? [])] };
        });
        const joined = joinVerdicts(per);
        if (left && joined.verdict === "pass") joined.notFollowed = [...joined.notFollowed, `${left} test thread(s) kept as their reach only (VG_TEST_THREADS=full keeps tests whole) were not checked`];
        results.push({ ...row, described: describeRun1Check(clause), ...joined, threads: per });
      } else if (isClaimCheck(clause)) {
        const r = checkClaim(clause, claimFactsNow());
        const offenders = r.counterexamples?.map((x) => `${x.file}${x.line ? `:${x.line}` : ""} ${x.what}`)
          ?? (r.verdict === "contradicted" ? (r.observed ?? []).filter((o) => !clause.objects.includes(o)) : []);
        results.push({ ...row, described: claimInWords(clause), verdict: CLAIM_VERDICT[r.verdict], reason: r.reason, offenders, notFollowed: [] });
      } else {
        results.push({ ...row, described: "malformed check", verdict: "unverifiable", reason: "the check's shape matches no verb; refused at the boundary, never coerced", offenders: [], notFollowed: [] });
      }
    }
  }
  // a site a person waived, while the test that pins it is unchanged (rule_waivers.ts)
  const waivers = new Map(constraints.filter((c) => c.waivers?.length).map((c) => [c.id, c.waivers!]));
  const rows = waivers.size ? applyWaivers(results, waivers, root) : results;
  const summary = { checked: rows.length, violated: 0, unverifiable: 0, pass: 0 };
  for (const r of rows) summary[r.verdict] += 1;
  return { results: rows, unchecked, summary, routed };
}

/** A rule's one verdict over all its clauses: the worst, or null when it has none. */
export function ruleVerdict(rows: readonly RuleCheckRow[]): RuleVerdict | null {
  if (!rows.length) return null;
  return rows.reduce<RuleVerdict>((w, r) => (VERDICT_RANK[r.verdict] > VERDICT_RANK[w] ? r.verdict : w), "pass");
}
