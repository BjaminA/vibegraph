// The plan scope on disk (2026-10-27, PLAN-M-PLANFLOW C1):
// `.vibegraph/plan-scope.json`, a stated file (carried by git, snapshotted with
// the code). A draft lands as PROPOSED lines beside the agreed ones; only a
// person agrees or drops a line; a person's own line is agreed as written, an
// agent's waits. A line goes STALE when what it cites changes (the Brief's
// citation check). The roadmap is drafted only once the scope is agreed.

import * as fs from "fs";
import * as path from "path";
import { scopeState, SCOPE_KINDS, SCOPE_LIMITS, type PlanScope, type ScopeKind, type ScopeLine } from "../shared/plan_scope_types.ts";
import type { DecisionDoor } from "../shared/decision_door.ts";
import { citationChange } from "./brief_store.ts";
import type { BriefFacts } from "./brief_facts.ts";

export const PLAN_SCOPE_FILE = path.join(".vibegraph", "plan-scope.json");

export const emptyScope = (): PlanScope => ({ version: "1", lines: [], hashes: {}, history: [] });

/** Shape-checked at the boundary: a file a person or another tool wrote. */
export function validateScope(x: unknown): string | null {
  const s = x as PlanScope;
  if (!s || typeof s !== "object" || s.version !== "1") return "plan-scope.json: version \"1\" expected";
  if (!Array.isArray(s.lines)) return "plan-scope.json: lines must be an array";
  const ids = new Set<string>();
  for (const [i, l] of s.lines.entries()) {
    if (!l || typeof l.id !== "string" || ids.has(l.id)) return `lines[${i}]: a unique id`;
    ids.add(l.id);
    if (!SCOPE_KINDS.includes(l.kind)) return `lines[${i}]: kind must be ${SCOPE_KINDS.join("|")}`;
    if (typeof l.text !== "string" || !l.text.trim()) return `lines[${i}]: text`;
    if (!Array.isArray(l.cites)) return `lines[${i}]: cites must be an array`;
    if (!["proposed", "agreed", "dropped"].includes(l.status)) return `lines[${i}]: status`;
  }
  if (!s.hashes || typeof s.hashes !== "object") return "plan-scope.json: hashes";
  return null;
}

export function loadScope(root: string): PlanScope | null {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(path.join(root, PLAN_SCOPE_FILE), "utf-8")); } catch { return null; }
  const err = validateScope(raw);
  if (err) { console.warn(`  [PlanScope] ${err}: ignoring the file`); return null; }
  const s = raw as PlanScope;
  return { ...s, history: Array.isArray(s.history) ? s.history : [] };
}

export function saveScope(root: string, scope: PlanScope): void {
  const file = path.join(root, PLAN_SCOPE_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(scope, null, 2) + "\n", "utf-8");
  fs.renameSync(tmp, file);
}

const nextId = (scope: PlanScope) => `s${1 + Math.max(0, ...scope.lines.map((l) => Number(l.id.slice(1)) || 0))}`;

export interface DraftedLines {
  lines: Array<Pick<ScopeLine, "kind" | "text" | "cites" | "plan" | "dropped">>;
  hashes: Record<string, string>;
  basis: Record<string, string>;
  codeHashes: NonNullable<PlanScope["codeHashes"]>;
  anchors: NonNullable<PlanScope["anchors"]>;
  model: string;
  refused: Array<{ item: string; reason: string }>;
  omitted: string[];
}

/** A draft's lines land PROPOSED; the earlier draft's proposed lines go (the
 *  new draft saw them as the current state). Agreed and person lines stay. */
export function proposeScope(scope: PlanScope | null, d: DraftedLines, now: Date = new Date()): PlanScope {
  const base = scope ?? emptyScope();
  const kept = base.lines.filter((l) => !(l.status === "proposed" && l.by === "model"));
  const next: PlanScope = {
    ...base, lines: kept, scheme: 2,
    hashes: { ...base.hashes, ...d.hashes }, basis: { ...(base.basis ?? {}), ...d.basis },
    codeHashes: { ...(base.codeHashes ?? {}), ...d.codeHashes }, anchors: { ...(base.anchors ?? {}), ...d.anchors },
    drafted: { model: d.model, at: now.toISOString(), refused: d.refused, omitted: d.omitted },
  };
  for (const l of d.lines) {
    next.lines.push({ id: nextId(next), kind: l.kind, text: l.text, cites: l.cites, ...(l.plan?.length ? { plan: l.plan } : {}), ...(l.dropped?.length ? { dropped: l.dropped } : {}), status: "proposed", by: "model", at: now.toISOString() });
  }
  return next;
}

export interface Who { who: string; via?: DecisionDoor }

/** A person agrees or drops one line, or every proposed line (`all`). */
export function decideScope(scope: PlanScope, id: string, decision: "agree" | "drop", by: Who, now: Date = new Date()): { scope?: PlanScope; error?: string; detail?: string } {
  const targets = id === "all" ? scope.lines.filter((l) => l.status === "proposed") : scope.lines.filter((l) => l.id === id && l.status !== "dropped");
  if (!targets.length) return { error: id === "all" ? "no line of the plan scope waits for a decision" : `no live line ${id} in the plan scope` };
  const ids = new Set(targets.map((l) => l.id));
  const at = now.toISOString();
  const lines = scope.lines.map((l) => (ids.has(l.id) ? { ...l, status: decision === "agree" ? "agreed" as const : "dropped" as const, who: by.who, ...(by.via ? { via: by.via } : {}) } : l));
  const history = [...scope.history, ...targets.map((l) => ({ at, who: by.who, ...(by.via ? { via: by.via } : {}), line: l.id, decision }))];
  return { scope: { ...scope, lines, history }, detail: `${decision === "agree" ? "agreed" : "dropped"} ${targets.map((l) => l.id).join(", ")}` };
}

/** A line written by hand: a person's is agreed as written (it is their own
 *  statement, so it cites nothing), an agent's waits for a person. */
export function addScopeLine(scope: PlanScope | null, line: { kind: unknown; text: unknown; plan?: unknown }, by: Who & { as: "person" | "agent" }, now: Date = new Date()): { scope?: PlanScope; error?: string; detail?: string } {
  const base = scope ?? emptyScope();
  if (!SCOPE_KINDS.includes(line.kind as ScopeKind)) return { error: `kind must be ${SCOPE_KINDS.join(", ")}` };
  const text = typeof line.text === "string" ? line.text.trim().replace(/\s+/g, " ") : "";
  if (!text) return { error: "a line needs its text" };
  if (text.length > SCOPE_LIMITS.text) return { error: `a line is at most ${SCOPE_LIMITS.text} characters` };
  const kind = line.kind as ScopeKind;
  if (base.lines.filter((l) => l.kind === kind && l.status !== "dropped").length >= SCOPE_LIMITS[kind]) return { error: `the plan scope holds at most ${SCOPE_LIMITS[kind]} "${kind}" lines: drop or merge one first` };
  const plan = Array.isArray(line.plan) ? line.plan.filter((p): p is string => typeof p === "string").slice(0, SCOPE_LIMITS.plan) : [];
  const id = nextId(base);
  const at = now.toISOString();
  const person = by.as === "person";
  const l: ScopeLine = { id, kind, text, cites: [], ...(plan.length ? { plan } : {}), status: person ? "agreed" : "proposed", by: by.as, at, ...(person ? { who: by.who, ...(by.via ? { via: by.via } : {}) } : {}) };
  return { scope: { ...base, lines: [...base.lines, l], history: [...base.history, { at, who: by.who, ...(by.via ? { via: by.via } : {}), line: id, decision: "add" }] }, detail: `${person ? "added" : "proposed"} ${id}` };
}

/** A line's text changed: a person's edit stays agreed, an agent's waits again. */
export function editScopeLine(scope: PlanScope, id: string, text: unknown, by: Who & { as: "person" | "agent" }, now: Date = new Date()): { scope?: PlanScope; error?: string; detail?: string } {
  const t = typeof text === "string" ? text.trim().replace(/\s+/g, " ") : "";
  if (!t || t.length > SCOPE_LIMITS.text) return { error: `a line is 1 to ${SCOPE_LIMITS.text} characters` };
  const l = scope.lines.find((x) => x.id === id && x.status !== "dropped");
  if (!l) return { error: `no live line ${id} in the plan scope` };
  const at = now.toISOString();
  const person = by.as === "person";
  const lines = scope.lines.map((x) => (x.id === id ? { ...x, text: t, status: person ? "agreed" as const : "proposed" as const, ...(person ? { who: by.who, ...(by.via ? { via: by.via } : {}) } : {}) } : x));
  return { scope: { ...scope, lines, history: [...scope.history, { at, who: by.who, ...(by.via ? { via: by.via } : {}), line: id, decision: "edit" }] }, detail: `${person ? "edited" : "proposed an edit to"} ${id}` };
}

type StaleFacts = Pick<BriefFacts, "cites" | "code" | "legacy" | "anchorNow" | "reread">;

/** Each live line with the citations that changed since it was written. */
export function scopeWithStaleness(scope: PlanScope, facts: StaleFacts | null): PlanScope {
  if (!facts) return scope;
  const lines = scope.lines.map((l) => {
    if (l.status === "dropped" || !l.cites.length) return l;
    const stale: string[] = [], why: string[] = [];
    for (const c of l.cites) { const w = citationChange(c, scope, facts); if (w) { stale.push(c); why.push(w); } }
    const { stale: _s, staleWhy: _w, ...rest } = l;
    return stale.length ? { ...rest, stale, staleWhy: why } : rest;
  });
  return { ...scope, lines };
}

/** The gate a roadmap draft passes: the scope is agreed. */
export function scopeGate(root: string): { ok: true } | { ok: false; why: string } {
  const s = scopeState(loadScope(root));
  return s.blocks ? { ok: false, why: `Agree the plan scope before drafting a roadmap: ${s.blocks}.` } : { ok: true };
}

/** The agreed lines, by kind, as the roadmap drafter reads them. */
export function scopeForRoadmap(scope: PlanScope | null): string[] {
  const agreed = (scope?.lines ?? []).filter((l) => l.status === "agreed");
  if (!agreed.length) return [];
  const out = ["Agreed plan scope (a person agreed each line; build what is IN, nothing OUT, and make every DONE WHEN reachable by some stage):"];
  for (const k of SCOPE_KINDS) for (const l of agreed.filter((x) => x.kind === k)) out.push(`  - ${k.toUpperCase()}: ${l.text}${l.plan?.length ? ` [${l.plan.join(", ")}]` : ""}`);
  return out;
}
