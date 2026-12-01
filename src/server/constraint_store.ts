// M-CONTRACT.3 (PLAN-M-CONTRACT.md) — STATED constraints: the architecture
// facts no IR can see — which proxy fronts that URL, what schema a payload
// must keep, what a backend call requires, which performance lever to pull
// (batch vs. round-trip) — stated by a HUMAN, by an ORCHESTRATOR brief the
// human confirmed, or by an AGENT over MCP; ROUTED to threads by scope;
// injected with their PROVENANCE on every line.
//
// The IR-derived contract (thread_contract.ts) says what the code DOES; a
// constraint says what it must KEEP doing. The two never blur: a constraint
// is never presented as IR fact, and IR fact never carries a source label.
//
// Store: <analyzedRoot>/.vibegraph/constraints.json (out of the IR, rule
// X5, beside thread-skills). Pure node builtins, validated at the boundary.

import * as fs from "fs";
import * as path from "path";
// Wire shapes live in protocol.ts (the board renders the same record the
// store persists); re-exported here so server code has one import point.
import type {
  ConstraintRecord, ConstraintKind, ConstraintScope, ConstraintSource, StackPolicy,
} from "../shared/protocol.ts";
import { ROLE_LABEL, STACK_ROLES, isSafeToolName, type StackRole } from "../shared/stack_taxonomy.ts";
import { isConstraintCheck, type ConstraintCheck } from "./constraint_grammar.ts";
// Quality layer — the five Run 1 verbs, validated by their own operand checks.
import { isRun1Check, type Run1Check } from "./quality/verbs/index.ts";
import { demoteOrphanedPromotions } from "./plan_store.ts";
import { stampWriter } from "./writer_stamp.ts";
import { scopeReaches, type RoutableThread } from "../shared/scope_route.ts";
// RC1 — a model's claim about the code, decided against the IR (rule_claims.ts).
import { isClaimCheck, type ClaimCheck } from "../shared/rule_claim_types.ts";
import { backupRatified } from "./rule_backup.ts";
import { readWaivers } from "./rule_waivers.ts";
export type AnyConstraintCheck = ConstraintCheck | Run1Check | ClaimCheck;

export type Constraint = ConstraintRecord;
export type { ConstraintKind, ConstraintScope, ConstraintSource, StackPolicy };

export const CONSTRAINTS_FILE = path.join(".vibegraph", "constraints.json");
/** Prompt budget for the routed block — mirrors the skill-injection idea:
 *  a constraint that cannot ride a prompt is named as omitted, never
 *  silently dropped. */
export const CONSTRAINT_BUDGET_CHARS = 6000;

/** Pinned against the protocol union: a kind added there without a
 *  validator entry here is a type error, not a silent pass-through. */
export const CONSTRAINT_KINDS: readonly ConstraintKind[] = [
  "payload-schema", "proxy", "backend-call", "perf-lever", "invariant", "objective",
  // M-STACK.2 — the only kind that carries a structured `policy`.
  "stack-policy",
];

/** M-STACK.2 — the rules a stack policy can state. `replace-with` is the
 *  only one that REQUIRES `with`. */
export const STACK_RULES: readonly StackPolicy["rule"][] = ["require", "prefer", "forbid", "replace-with",
  // M-CMD.3 — a CLASSIFICATION: names the tool's role (required) and
  // decides nothing about its use. What the classify pass writes.
  "describe"];

export interface ConstraintInput {
  kind: ConstraintKind;
  text: string;
  scope: ConstraintScope;
  note?: string;
  /** 2026-10-17 — the prose sentence this rule was read from (constraints add --cite) */
  cite?: { file: string; line: number; quote: string };
  policy?: StackPolicy;
  /** M-GRAMMAR — the CHECKABLE half, on ANY kind. `text` stays the sentence
   *  a worker reads; this is what the pre-checks evaluate against the IR. */
  check?: AnyConstraintCheck;
  /** M-SWEEP W6 — several clauses of one constraint, each checkable. */
  checks?: AnyConstraintCheck[];
}

const MAX_TEXT = 1200;

// ── boundary validation (WS payloads / MCP args / orchestrator output land here) ──

export function validateConstraintInput(x: unknown): { ok: true; value: ConstraintInput } | { ok: false; error: string } {
  if (!x || typeof x !== "object") return { ok: false, error: "constraint must be an object" };
  const r = x as Record<string, unknown>;
  if (!CONSTRAINT_KINDS.includes(r.kind as ConstraintKind)) {
    return { ok: false, error: `kind must be one of ${CONSTRAINT_KINDS.join(", ")}` };
  }
  if (typeof r.text !== "string" || !r.text.trim()) return { ok: false, error: "text must be a non-empty string" };
  if (r.text.length > MAX_TEXT) return { ok: false, error: `text over ${MAX_TEXT} chars` };
  const scopeRaw = (r.scope ?? { all: true }) as Record<string, unknown>;
  if (typeof scopeRaw !== "object") return { ok: false, error: "scope must be an object" };
  const scope: ConstraintScope = {};
  if (scopeRaw.all === true) scope.all = true;
  const strList = (v: unknown): string[] | null =>
    Array.isArray(v) && v.every((s) => typeof s === "string" && s.trim()) ? (v as string[]).map((s) => s.trim()) : null;
  if (scopeRaw.entryPointIds !== undefined) {
    const ids = strList(scopeRaw.entryPointIds);
    if (!ids) return { ok: false, error: "scope.entryPointIds must be a list of non-empty strings" };
    if (ids.length) scope.entryPointIds = ids;
  }
  if (scopeRaw.files !== undefined) {
    const files = strList(scopeRaw.files);
    if (!files) return { ok: false, error: "scope.files must be a list of non-empty strings" };
    if (files.length) scope.files = files;
  }
  // M-STACK.2 — scope by TOOL. Names ride prompts and are compared against
  // the stack index, so they take the taxonomy's charset, not free text.
  if (scopeRaw.stack !== undefined) {
    const tools = strList(scopeRaw.stack);
    if (!tools) return { ok: false, error: "scope.stack must be a list of non-empty tool names" };
    const bad = tools.filter((t) => !isSafeToolName(t));
    if (bad.length) return { ok: false, error: `scope.stack has invalid tool name(s): ${bad.join(", ")}` };
    if (tools.length) scope.stack = tools;
  }
  if (!scope.all && !scope.entryPointIds && !scope.files && !scope.stack) {
    return { ok: false, error: "scope must name threads (entryPointIds), files, tools (stack), or all: true" };
  }
  const value: ConstraintInput = { kind: r.kind as ConstraintKind, text: r.text.trim(), scope };
  if (typeof r.note === "string" && r.note.trim()) value.note = r.note.trim().slice(0, 300);
  if (r.cite !== undefined) {
    const c = r.cite as Record<string, unknown> | null;
    if (!c || typeof c !== "object" || typeof c.file !== "string" || !c.file.trim() || /(^|\/)\.\.(\/|$)/.test(c.file)
      || typeof c.line !== "number" || !Number.isInteger(c.line) || c.line < 1 || typeof c.quote !== "string" || !c.quote.trim()) {
      return { ok: false, error: "cite must be {file, line ≥ 1, quote} — the prose sentence the rule was read from" };
    }
    value.cite = { file: c.file.trim(), line: c.line, quote: c.quote.trim().slice(0, 400) };
  }

  // M-GRAMMAR — a malformed check is REFUSED at the boundary, never dropped
  // silently and never coerced. Storing a constraint whose check does not
  // parse would leave a rule that LOOKS enforced and is not, which is the
  // exact failure this grammar exists to end.
  if (r.check !== undefined) {
    if (!isConstraintCheck(r.check) && !isRun1Check(r.check) && !isClaimCheck(r.check)) {
      return {
        ok: false,
        error: "check must be one of: {rule:\"callers-only\", target, files?/functions?}, "
          + "{rule:\"import-only\", tool, files, runsIn?: browser|server}, {rule:\"writers-only\", zone, files?/functions?}, {rule:\"runs-through\", scripts?/table?, through, as?}, {rule:\"broker-allows\", broker, commands}, {rule:\"calls-through\", target, through}, {rule:\"payload-keys\", target, require?/forbid?}, "
          + "{rule:\"guards\", target, guard}, {rule:\"not-in-loop\", target?/role?, except?}, "
          + "{rule:\"handles-failure\", scope}, {rule:\"annotated\", at}, {rule:\"co-changes\", when, require}, "
          + "{rule:\"claim\", predicate, subject, objects}",
      };
    }
    value.check = r.check;
  }
  // M-SWEEP W6 — the plural form, validated the same way: one malformed
  // clause refuses the whole constraint rather than silently storing a
  // rule that looks enforced and is not.
  if (r.checks !== undefined) {
    if (!Array.isArray(r.checks) || !r.checks.length) {
      return { ok: false, error: "checks must be a non-empty array of check objects" };
    }
    const bad = r.checks.findIndex((c) => !isConstraintCheck(c) && !isRun1Check(c) && !isClaimCheck(c));
    if (bad >= 0) {
      return { ok: false, error: `checks[${bad}] is not a valid check (see the check field's shapes)` };
    }
    value.checks = r.checks as AnyConstraintCheck[];
  }

  // M-STACK.2 — the structured policy: what a deterministic check reads,
  // beside the human sentence in `text`. REQUIRED on kind stack-policy
  // (the kind exists for it); ALLOWED on any other kind, because an
  // existing `proxy` constraint stating "HTTP leaves through the wrapper"
  // is the same decision with a different label — the checks read
  // `policy` wherever it appears, so none is ever silently unenforced.
  const policyRaw = r.policy;
  if (r.kind === "stack-policy" && (!policyRaw || typeof policyRaw !== "object")) {
    return { ok: false, error: "kind stack-policy needs a policy { tool, rule, with?, role?, reason? }" };
  }
  if (policyRaw !== undefined) {
    if (!policyRaw || typeof policyRaw !== "object") return { ok: false, error: "policy must be an object" };
    const p = policyRaw as Record<string, unknown>;
    if (!isSafeToolName(p.tool)) return { ok: false, error: "policy.tool must be a tool name" };
    if (!STACK_RULES.includes(p.rule as StackPolicy["rule"])) {
      return { ok: false, error: `policy.rule must be one of ${STACK_RULES.join(", ")}` };
    }
    const policy: StackPolicy = { tool: p.tool as string, rule: p.rule as StackPolicy["rule"] };
    if (p.rule === "replace-with") {
      if (!isSafeToolName(p.with)) return { ok: false, error: "policy.rule replace-with needs `with` (the tool to use instead)" };
      policy.with = p.with as string;
    } else if (isSafeToolName(p.with)) {
      policy.with = p.with as string;
    }
    if (p.role !== undefined) {
      if (!STACK_ROLES.includes(p.role as StackRole)) return { ok: false, error: `policy.role must be one of ${STACK_ROLES.join(", ")}` };
      policy.role = p.role as StackRole;
    }
    // M-CMD.3 — a description without a role classifies nothing, and
    // `unknown` is not a classification.
    if (p.rule === "describe" && (!policy.role || policy.role === "unknown")) {
      return { ok: false, error: "policy.rule describe needs a `role` other than unknown (it classifies the tool)" };
    }
    if (typeof p.reason === "string" && p.reason.trim()) policy.reason = p.reason.trim().slice(0, 300);
    value.policy = policy;
  }
  return { ok: true, value };
}

// ── persistence ──────────────────────────────────────────────────────────

function fileFor(root: string): string {
  return path.join(root, CONSTRAINTS_FILE);
}

export function loadConstraints(root: string): Constraint[] {
  const file = fileFor(root);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf-8")) as { version?: unknown; constraints?: unknown };
    if (raw.version !== "1" || !Array.isArray(raw.constraints)) return [];
    const out: Constraint[] = [];
    for (const c of raw.constraints as Record<string, unknown>[]) {
      const v = validateConstraintInput(c);
      if (!v.ok || typeof c.id !== "string") continue; // a mangled entry is dropped, never half-loaded
      const source: ConstraintSource = c.source === "orchestrator" || c.source === "agent" ? c.source : "human";
      // The rule's history and its open proposals (constraint_edit.ts) ride
      // along; a malformed entry in either is dropped, the rule is not.
      const objs = (x: unknown) => (Array.isArray(x) ? x.filter((y) => y && typeof y === "object") : []);
      const changes = objs(c.changes).filter((y: any) => typeof y.at === "string" && typeof y.field === "string");
      const proposals = objs(c.proposals).filter((y: any) => typeof y.id === "string" && y.patch && typeof y.patch === "object" && typeof y.why === "string");
      const waivers = readWaivers(c.waivers);
      out.push({
        id: c.id, ...v.value, source, createdAt: typeof c.createdAt === "string" ? c.createdAt : "",
        ...(changes.length ? { changes: changes as Constraint["changes"] } : {}),
        ...(proposals.length ? { proposals: proposals as Constraint["proposals"] } : {}),
        ...(waivers.length ? { waivers } : {}),
        // 2026-11-11: an agent's ratification in autonomous mode (autonomy.ts), only on an agent's rule
        ...(source === "agent" && isAgentRatification(c.ratified) ? { ratified: c.ratified } : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** RC5 — the entries loadConstraints could not read, each with why: they are
 *  never used and never silently forgotten (`check` and the setup say so). */
export function droppedConstraints(root: string): Array<{ id: string | null; text: string | null; reason: string }> {
  const file = fileFor(root);
  if (!fs.existsSync(file)) return [];
  let raw: { version?: unknown; constraints?: unknown };
  try { raw = JSON.parse(fs.readFileSync(file, "utf-8")); } catch (e) { return [{ id: null, text: null, reason: `${CONSTRAINTS_FILE} is not valid JSON (${(e as Error).message})` }]; }
  if (raw.version !== "1") return [{ id: null, text: null, reason: `${CONSTRAINTS_FILE} is version ${JSON.stringify(raw.version)}; this version reads "1"` }];
  const out: Array<{ id: string | null; text: string | null; reason: string }> = [];
  for (const c of Array.isArray(raw.constraints) ? raw.constraints as Record<string, unknown>[] : []) {
    const id = c && typeof c.id === "string" ? c.id : null;
    const text = c && typeof c.text === "string" ? c.text.slice(0, 120) : null;
    if (!c || typeof c !== "object") { out.push({ id, text, reason: "not an object" }); continue; }
    const v = validateConstraintInput(c);
    if (!v.ok) out.push({ id, text, reason: v.error });
    else if (!id) out.push({ id, text, reason: "it has no id" });
  }
  return out;
}

/** The fields this version understands on a stored constraint. */
const KNOWN_FIELDS = new Set(["id", "kind", "text", "scope", "note", "policy", "check", "checks", "source", "createdAt", "changes", "proposals", "waivers", "ratified"]);

/** 2026-10-02 — refuse to write what this version cannot ROUND-TRIP. An older
 *  CLI rewrote constraints.json and dropped every rule it did not understand
 *  (a check verb added later, a field it did not know): loading skipped them,
 *  and the next save wrote the file without them. Now a save re-reads the file:
 *  a version this code does not read is refused outright (a fresh file with
 *  one rule would have replaced it); a rule it could not read is carried
 *  through verbatim; a field it does not know rides on its rule. */
export class ConstraintsNotRoundTrippable extends Error {}

export function saveConstraints(root: string, list: Constraint[]): void {
  const file = fileFor(root);
  let carried: Record<string, unknown>[] = [];
  const extras = new Map<string, Record<string, unknown>>();
  if (fs.existsSync(file)) {
    let raw: { version?: unknown; constraints?: unknown } | null = null;
    try { raw = JSON.parse(fs.readFileSync(file, "utf-8")); } catch { raw = null; }
    if (!raw || typeof raw !== "object") throw new ConstraintsNotRoundTrippable(`${CONSTRAINTS_FILE} is not valid JSON — fix or move it; refusing to overwrite it`);
    if (raw.version !== "1") throw new ConstraintsNotRoundTrippable(`${CONSTRAINTS_FILE} is version ${JSON.stringify(raw.version)} — this VibeGraph reads version "1" and refuses to rewrite a file it cannot round-trip (upgrade vibegraph-knowledge)`);
    const kept = new Set(list.map((c) => c.id));
    const readable = new Set(loadConstraints(root).map((c) => c.id));
    for (const c of Array.isArray(raw.constraints) ? raw.constraints as Record<string, unknown>[] : []) {
      if (!c || typeof c !== "object") continue;
      const id = typeof c.id === "string" ? c.id : null;
      if (!id || !readable.has(id)) { if (!id || !kept.has(id)) carried.push(c); continue; }
      const unknown = Object.fromEntries(Object.entries(c).filter(([k]) => !KNOWN_FIELDS.has(k)));
      if (Object.keys(unknown).length) extras.set(id, unknown);
    }
  }
  const out = [...list.map((c) => (extras.has(c.id) ? { ...extras.get(c.id), ...c } : c)), ...carried];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ version: "1", constraints: out }, null, 2) + "\n", "utf-8");
  fs.renameSync(`${file}.tmp`, file);
  stampWriter(root, "constraints.json");
  // RC5 — the ratified rules, kept outside the project so a re-init can offer them back
  backupRatified(root, list);
}

function nextId(list: Constraint[]): string {
  let max = 0;
  for (const c of list) {
    const m = /^c(\d+)$/.exec(c.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `c${max + 1}`;
}

export function addConstraint(
  root: string, input: ConstraintInput, source: ConstraintSource, now: () => Date = () => new Date(),
): Constraint {
  const list = loadConstraints(root);
  // an id held by a rule this version could not read is still taken
  let rawIds: Array<{ id: string }> = [];
  try { rawIds = (JSON.parse(fs.readFileSync(fileFor(root), "utf-8")).constraints ?? []).filter((x: any) => typeof x?.id === "string"); } catch { /* no file yet */ }
  const c: Constraint = { id: nextId([...list, ...rawIds] as Constraint[]), ...input, source, createdAt: now().toISOString() };
  list.push(c);
  saveConstraints(root, list);
  return c;
}

export function removeConstraint(root: string, id: string): boolean {
  return removeConstraintAndDemote(root, id).removed;
}

/** Remove a constraint; a planned rule that was promoted into it is a planned
 *  rule again (plan_store.demoteOrphanedPromotions) — `demoted` names them. */
export function removeConstraintAndDemote(root: string, id: string): { removed: boolean; demoted: string[] } {
  const list = loadConstraints(root);
  const next = list.filter((c) => c.id !== id);
  if (next.length === list.length) return { removed: false, demoted: [] };
  saveConstraints(root, next);
  return { removed: true, demoted: demoteOrphanedPromotions(root, new Set(next.map((c) => c.id))) };
}

/** H2H #2 finding (2026-09-07): the brief RESTATED the five human
 *  constraints it had been shown as "global constraints", and the
 *  objective gate persisted them again as orchestrator-stated — twelve
 *  entries for five facts, and the human's authoritative copy now had
 *  an unreviewed twin. A duplicate is a constraint whose normalised text
 *  contains, or is contained by, an existing one's. */
export function findDuplicate(list: Constraint[], text: string): Constraint | null {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim();
  const candidate = norm(text);
  if (candidate.length < 20) return null;
  for (const c of list) {
    const existing = norm(c.text);
    if (existing.length < 20) continue;
    if (candidate.includes(existing) || existing.includes(candidate)) return c;
  }
  return null;
}

// ── routing ──────────────────────────────────────────────────────────────

export type { RoutableThread } from "../shared/scope_route.ts";

/** 2026-10-01 — the files a constraint is STATED for, out of `files`: its
 *  `scope.files` (a path ending "/" is a folder — routeConstraints' rule) or,
 *  for `scope.all`, every file. What a `files`-scoped verb
 *  (`handles-failure` with scope "files") reads when no packet supplies an
 *  edit scope — before, it got none and answered "no files were supplied". */
export function statedScopeFiles(c: Pick<Constraint, "scope">, files: readonly string[]): string[] {
  if (c.scope.all) return [...files];
  const want = c.scope.files ?? [];
  return files.filter((f) => want.some((w) => (w.endsWith("/") ? f.startsWith(w) : f === w)));
}

/** Deterministic: a constraint reaches a thread when its scope names the
 *  thread, a file the thread reaches (or a directory prefix of one), a
 *  TOOL the thread's stack uses, or everything. Order preserved
 *  (statement order = priority). */
export function routeConstraints(list: Constraint[], thread: RoutableThread): Constraint[] {
  // the predicate lives in src/shared/scope_route.ts: the Rules panel previews with it
  return list.filter((c) => scopeReaches(c.scope, thread));
}

const SOURCE_LABEL: Record<ConstraintSource, string> = {
  human: "human-stated — authoritative",
  orchestrator: "orchestrator-stated from the objective the human confirmed — verify against the code before relying on it",
  agent: "agent-stated over MCP — NOT reviewed by a human",
};

/** Render the routed constraints for a prompt, provenance on every line,
 *  under a budget that names what it drops. null when nothing routes. */
/** M-STACK.2 — the policy as an imperative a reader (and a deterministic
 *  check) can act on, ahead of the human sentence. */
export function policySentence(p: StackPolicy): string {
  switch (p.rule) {
    case "require": return `require ${p.tool}`;
    case "prefer": return `prefer ${p.tool}${p.with ? ` over ${p.with}` : ""}`;
    case "forbid": return `forbid ${p.tool}${p.with ? ` in favour of ${p.with}` : ""}`;
    case "replace-with": return `replace ${p.tool} with ${p.with}`;
    case "describe": return `${p.tool} is classified as ${p.role ? ROLE_LABEL[p.role] : "a tool"}`;
  }
}

/** 2026-10-17 — a `describe` policy CLASSIFIES a tool (what `classify` writes)
 *  and decides nothing. It feeds the stack index and the system spec; it is
 *  never a rule — not in `check`'s count, the hooks' rule lines, a rule count,
 *  a prompt's rule block or constraints.md's rules. A field run found 22 of
 *  them listed to every session as "stated rules from the people who run this
 *  code", and `check` reporting 22 rules with no checkable half. */
export function isClassification(c: { policy?: { rule?: string } | null }): boolean {
  return c.policy?.rule === "describe";
}
export function statedRules<T extends { policy?: { rule?: string } | null }>(list: readonly T[]): T[] {
  return list.filter((c) => !isClassification(c));
}

/** 2026-10-30: a rule a person stated or ratified, or the orchestrator stated,
 *  may block an edit, a packet or `check`. An agent-stated one no person has
 *  reviewed is checked and said, as advice, until `constraints ratify` (a field
 *  review: drafted rules no one had read blocked edits like reviewed ones). */
//
// 2026-11-11: an agent-stated rule the agent ratified with the project's
// autonomous mode on (autonomy.ts) may block too: the mode is a person's
// delegation of that review. Only a rule stamped so; turning the mode off
// takes the stamps back (`autonomous off`), so the rule waits for a person again.
export function rulesMayBlock(c: { source?: string | null; ratified?: { by?: string } | null }): boolean {
  return c.source !== "agent" || c.ratified?.by === "agent";
}

/** A rule that still waits for a person's review: an agent's or the
 *  orchestrator's, unless the agent ratified it in autonomous mode. */
export function awaitsReview(c: { source?: string | null; ratified?: { by?: string } | null }): boolean {
  return c.source !== "human" && c.ratified?.by !== "agent";
}

export function isAgentRatification(x: unknown): x is NonNullable<Constraint["ratified"]> {
  const r = x as Record<string, unknown> | null;
  return !!r && typeof r === "object" && r.by === "agent" && r.via === "autonomous" && typeof r.at === "string";
}

const AGENT_RATIFIED_LABEL = "agent-stated, ratified by the agent in autonomous mode";

/** The classifications as one line each (constraints.md): what a tool was filed as, by whom. */
export function formatClassificationsBlock(list: readonly Constraint[]): string | null {
  const cs = list.filter(isClassification);
  if (!cs.length) return null;
  return [
    `## Tool classifications (${cs.length}) — not rules`,
    "How a tool no table knew was filed (its role in system_spec.md). They decide nothing; a person ratifies or removes them (`vibegraph-knowledge constraints ratify|remove <id>`).",
    "",
    ...cs.map((c) => `- \`${c.policy!.tool}\` — ${c.policy!.role ? ROLE_LABEL[c.policy!.role] : "a tool"} (${c.id}, ${c.source === "human" ? "human-stated" : `${c.source}-stated, not reviewed`})`),
  ].join("\n");
}

export function formatConstraintsBlock(all: Constraint[], budget: number = CONSTRAINT_BUDGET_CHARS): string | null {
  return fitConstraints(all, budget).text;
}

/** The block, and which rules it holds and which the budget cut (2026-11-10: a
 *  caller that records "sent" must record only `included`; the hooks recorded
 *  every routed rule, so a cut rule read as delivered and was never sent again). */
export function fitConstraints(all: Constraint[], budget: number = CONSTRAINT_BUDGET_CHARS): { text: string | null; included: string[]; cut: string[] } {
  const routed = statedRules(all);
  if (routed.length === 0) return { text: null, included: [], cut: [] };
  const lines = ["## Constraints for this thread (STATED — not IR fact; the source of each line is named)"];
  let used = lines[0].length;
  const included: string[] = [], cut: string[] = [];
  for (const c of routed) {
    // A stack policy leads with its imperative; the human sentence follows.
    const head = c.policy ? `${policySentence(c.policy)} — ` : "";
    const reason = c.policy?.reason ? ` (reason: ${c.policy.reason})` : "";
    const line = `- [${c.kind} · ${c.ratified ? AGENT_RATIFIED_LABEL : SOURCE_LABEL[c.source]}] ${head}${c.text}${reason}${c.note ? ` (${c.note})` : ""}${c.cite ? ` — from ${c.cite.file}:${c.cite.line}` : ""}`;
    if (used + line.length > budget) { cut.push(c.id); continue; }
    lines.push(line);
    included.push(c.id);
    used += line.length + 1;
  }
  if (cut.length) lines.push(`- [${cut.length} more constraint(s) omitted — over the ${budget}-char budget; read .vibegraph/constraints.json]`);
  return { text: lines.join("\n"), included, cut };
}
