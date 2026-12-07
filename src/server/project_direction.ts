// PROJECT DIRECTION (2026-10-16, from a review: direction was six shipped
// skills a project could not extend, two of which fire everywhere and so
// select nothing, while the plan's principles reached no session but the
// hooks). The project's own "how we do things here", READ FROM ITS FACTS:
//
//   funnel   a tool the project reaches through a module of its own — the
//            stack index's funnel (`wraps`, `home`) — becomes "reach <tool>
//            through <funnel>", checked by `import-only` (allowTests);
//   guard    a data zone whose every write runs behind one check
//            (write_guards.ts) becomes "writes to <zone> are decided by <check>";
//   plan     an AGREED plan principle (policy) is carried as it is, its check
//            with it.
//
// Zero tokens. The census PROPOSES; only a person agrees or drops. A rule a
// person dropped is never proposed again (the facts can change; the decision
// stands). An agreed rule whose facts moved is marked `changed` — never
// silently re-worded under the person's agreement, never un-agreed either.
// Direction is advice: it reaches the session as headlines and is checked
// after edits as a note; a rule that must block is a stated rule.

import * as fs from "fs";
import * as path from "path";
import { createHash } from "crypto";
import type { ProjectDirection, ProjectRule } from "../shared/project_direction_wire.ts";
import type { ArchModelRecord, StackToolRecord } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import { isTestFile } from "../shared/path_match.ts";
import { ROLE_LABEL } from "../shared/stack_taxonomy.ts";
import { moreCandidates } from "./census_more.ts";
import { guardedWrites, type IrNodeLike } from "./write_guards.ts";
import { loadPlan } from "./plan_store.ts";
import { loadConstraints } from "./constraint_store.ts";

export type { ProjectDirection, ProjectRule } from "../shared/project_direction_wire.ts";

export const DIRECTION_FILE = path.join(".vibegraph", "direction.json");
const EMPTY: ProjectDirection = { version: "1", rules: [] };
const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 12);

export function loadDirection(root: string): ProjectDirection {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, DIRECTION_FILE), "utf-8"));
    if (raw?.version !== "1" || !Array.isArray(raw.rules)) return { ...EMPTY, rules: [] };
    const rules = (raw.rules as ProjectRule[]).filter((r) => r && typeof r.id === "string" && typeof r.text === "string"
      && typeof r.basis === "string" && ["proposed", "agreed", "dropped"].includes(r.status));
    return { version: "1", rules, ...(typeof raw.censusAt === "string" ? { censusAt: raw.censusAt } : {}) };
  } catch { return { ...EMPTY, rules: [] }; }
}

export function saveDirection(root: string, d: ProjectDirection): void {
  const file = path.join(root, DIRECTION_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(d, null, 2) + "\n");
  fs.renameSync(`${file}.tmp`, file);
}

export type Candidate = Omit<ProjectRule, "id" | "status" | "decided" | "changed" | "missing">;

export interface CensusInput {
  stack: { tools: StackToolRecord[] };
  model: Pick<ArchModelRecord, "nodes" | "edges">;
  files: Record<string, { nodes?: IrNodeLike[] }>;
  plan?: Plan | null;
  /** the stated rules (constraints.json): a tool one already limits is not proposed again */
  stated?: Array<{ check?: unknown; checks?: unknown[] }>;
}

/** The census of a project on disk: its plan and its stated rules read the
 *  same way by every caller (the CLI, the Direction panel, the inbox, the
 *  rule draft). */
export function censusAt(root: string, facts: Omit<CensusInput, "plan" | "stated">): Candidate[] {
  let plan: Plan | null = null;
  try { plan = loadPlan(root); } catch { plan = null; }
  let stated: CensusInput["stated"] = [];
  try { stated = loadConstraints(root); } catch { stated = []; }
  return census({ ...facts, plan, stated });
}

/** 2026-12-04 (plan feedback 9) — what the census is waiting on: the plan's
 *  rules count here only once a person agrees them, so a census of "0 rules"
 *  over a plan full of proposed principles says why. "" when nothing waits. */
export function censusWaiting(root: string): string {
  let plan: Plan | null = null;
  try { plan = loadPlan(root); } catch { plan = null; }
  const waiting = (plan?.policies ?? []).filter((p) => p.status === "proposed");
  if (!waiting.length) return "";
  return `${waiting.length} planned rule(s) are proposed, not agreed (${waiting.slice(0, 5).map((p) => p.id).join(", ")}${waiting.length > 5 ? ", …" : ""}): the census counts a plan rule once a person agrees it — \`plan review\` lists them`;
}

/** What the facts show the project already does, as candidate rules. */
export function census(input: CensusInput): Candidate[] {
  const out: Candidate[] = [];
  const toolByName = new Map(input.stack.tools.map((t) => [t.tool, t]));
  // funnel — a project module that wraps a tool, used by several files
  // a tool a stated rule already limits to named files is that rule's: the
  // census does not propose its twin (live run: d2/d3 restated c51/c52)
  const statedImportOnly = new Set((input.stated ?? []).flatMap((c) => [...(c.checks ?? []), ...(c.check ? [c.check] : [])])
    .filter((k): k is { rule: string; tool: string } => !!k && typeof k === "object" && (k as { rule?: unknown }).rule === "import-only" && typeof (k as { tool?: unknown }).tool === "string")
    .map((k) => k.tool));
  // 2026-10-30, a field review's §6.8: a funnel check over its one tool passed
  // while another tool of the same role was used beside it ("every HTTP request
  // goes through net.py" passed with http.client elsewhere). A funnel wrapping
  // a tool of a ROLE OF OPERATION is checked by role (`role-only`), its
  // allow-list every file using any tool of that role today; another role's
  // tool keeps `import-only`, and says what that leaves out
  const ROLE_OF_OPERATION = new Set(["http-client", "db", "cache", "queue", "model-api", "platform", "process", "remote", "cloud", "storage"]);
  const usersOfRole = (role: string) => new Set(input.stack.tools.filter((t) => t.role === role && t.origin !== "project")
    .flatMap((t) => ((t as { evidence?: Array<{ file: string; kind?: string }> }).evidence ?? []).filter((e) => e.kind !== "config").map((e) => e.file)));
  const roleDone = new Set<string>();
  // a role a stated rule already limits is that rule's, as a tool is above
  const statedRoleOnly = new Set((input.stated ?? []).flatMap((c) => [...(c.checks ?? []), ...(c.check ? [c.check] : [])])
    .filter((k): k is { rule: string; role: string } => !!k && typeof k === "object" && (k as { rule?: unknown }).rule === "role-only" && typeof (k as { role?: unknown }).role === "string")
    .map((k) => k.role));
  for (const f of input.stack.tools) {
    if (f.origin !== "project" || !f.home || !(f.wraps ?? []).length) continue;
    // the files that take a WRAPPING binding, not every importer — the first
    // live run proposed "52 files use fetch through lib/utils.ts" when 52
    // imported it for `cn()` (stack.ts → funnel_users.ts)
    const users = (f.users ?? f.files).filter((x) => x !== f.home && !isTestFile(x));
    if (users.length < 2) continue;
    for (const w of f.wraps ?? []) {
      if (statedImportOnly.has(w)) continue;
      // a file that USES it: a manifest line declaring the dependency is not
      // a use (the live run listed package.json as "reaching drizzle directly")
      const tool = toolByName.get(w) as { files?: string[]; evidence?: Array<{ file: string; kind?: string }> } | undefined;
      const usedIn = new Set((tool?.evidence ?? []).filter((e) => e.kind !== "config").map((e) => e.file));
      const direct = (tool?.files ?? []).filter((x) => x !== f.home && !isTestFile(x) && usedIn.has(x));
      // a habit, not a wish: most of the tool's use already goes through the funnel
      if (direct.length * 4 > users.length) continue;
      // `import-only` sees an import: a language global (fetch) is never
      // imported, so a check would pass on nothing — said, not checked
      const imported = (toolByName.get(w) as { evidence?: Array<{ kind?: string }> } | undefined)?.evidence?.some((e) => e.kind === "import" || e.kind === "include");
      const role = (toolByName.get(w) as { role?: string } | undefined)?.role ?? "";
      if (ROLE_OF_OPERATION.has(role)) {
        if (roleDone.has(`${f.home}|${role}`) || statedRoleOnly.has(role)) continue;
        roleDone.add(`${f.home}|${role}`);
        const label = ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? role;
        const others = [...usersOfRole(role)].filter((x) => x !== f.home && !isTestFile(x)).sort();
        out.push({
          text: `Make ${label} calls through ${f.tool} (${f.home}), not with another ${label} tool or directly`,
          why: `${users.length} files use ${w} through ${f.home}; ${others.length ? `${others.length} use a ${label} tool directly today (${others.slice(0, 3).join(", ")}${others.length > 3 ? ", …" : ""}), and the check allows those: it catches a new one` : "none reach a tool of that role directly"}; checked by role, so another ${label} tool beside ${w} is caught too`,
          basis: `funnel:${w}`, evidence: [f.home],
          check: { rule: "role-only", role, files: [f.home, ...others], allowTests: true },
          files: [f.home, ...users].slice(0, 40),
          stamp: hash({ f: f.home, role, users: users.length, others }),
        });
        continue;
      }
      out.push({
        text: `Reach ${w} through ${f.tool} (${f.home}), not directly`,
        why: `${users.length} files use ${w} through ${f.home}; ${direct.length ? `${direct.length} reach it directly (${direct.slice(0, 3).join(", ")}${direct.length > 3 ? ", …" : ""})${imported ? ", and the check allows those: it catches a new one" : ""}` : "none reach it directly"} — the funnel is the one place its use can change${imported ? `; the check covers ${w} only, not another tool${role ? ` of role ${role}` : ""}` : ` (${w} is a language global, not imported: not checked)`}`,
        basis: `funnel:${w}`, evidence: [f.home],
        // what the code does today passes: the files that reach it directly now
        // are allowed (a schema module imports the ORM by design); a NEW one is
        // what this rule exists to catch — never a check that fails on agreement
        ...(imported ? { check: { rule: "import-only", tool: w, files: [f.home, ...direct], allowTests: true } } : {}),
        files: [f.home, ...users].slice(0, 40),
        stamp: hash({ f: f.home, w, users: users.length, direct }),
      });
    }
  }
  // guard — every write to a zone runs behind one check
  const sites = new Map<string, number>();
  for (const e of input.model.edges) if (e.to.startsWith("zone:") && e.protocol === "write") sites.set(e.to, (sites.get(e.to) ?? 0) + (e.refs ?? []).filter((r) => r.nodeId).length);
  const byZone = new Map<string, ReturnType<typeof guardedWrites>>();
  for (const g of guardedWrites(input.model as never, input.files)) (byZone.get(g.zone) ?? byZone.set(g.zone, []).get(g.zone)!).push(g);
  const label = new Map(input.model.nodes.map((n) => [n.id, n.label]));
  for (const [zone, ws] of byZone) {
    const total = sites.get(zone) ?? 0;
    if (ws.length < 2 || ws.length !== total) continue;
    const fnOf = (check: string) => /^[A-Za-z_$][\w$.]*/.exec(check)?.[0] ?? check;
    const common = [...new Set(ws.flatMap((w) => w.guards.map((g) => fnOf(g.check))))].filter((fn) => ws.every((w) => w.guards.some((g) => fnOf(g.check) === fn)));
    if (!common.length) continue;
    const fn = common[0];
    const holds = ws.filter((w) => w.guards.some((g) => fnOf(g.check) === fn && g.when === "holds")).length;
    const name = label.get(zone) ?? zone;
    out.push({
      text: `Every write to ${name} is decided by ${fn}(…)`,
      why: `all ${ws.length} writes to ${name} in the code run behind ${fn}: ${holds} only when it holds, ${ws.length - holds} only when it fails (${ws.slice(0, 3).map((w) => `${w.file}:${w.line}`).join(", ")}${ws.length > 3 ? ", …" : ""})`,
      basis: `guard:${zone}`, evidence: ws.map((w) => `${w.file}:${w.line}`).slice(0, 8),
      files: [...new Set(ws.map((w) => w.file))],
      stamp: hash(ws.map((w) => [w.file, w.line, w.guards])),
    });
  }
  // plan — an agreed principle, as the plan states it
  for (const p of input.plan?.policies ?? []) {
    if (p.status !== "agreed") continue;
    out.push({
      text: p.text, why: p.why || "the agreed plan states it", basis: `plan:policies:${p.id}`, evidence: [`plan:policies:${p.id}`],
      ...(p.check ? { check: p.check } : {}), ...(p.files?.length ? { files: p.files } : {}),
      stamp: hash([p.text, p.why, p.check ?? null, p.files ?? null]),
    });
  }
  // 2026-10-30 (a field review's §3.7.6): writes after a call, folders'
  // imports, a folder's writers (census_more.ts); a check a stated rule
  // already carries is that rule's
  const statedChecks = new Set((input.stated ?? []).flatMap((c) => [...(c.checks ?? []), ...(c.check ? [c.check] : [])]).map((k) => JSON.stringify(k)));
  for (const c of moreCandidates(input.files as never)) if (!statedChecks.has(JSON.stringify(c.check))) out.push(c);
  return out;
}

/** Fold a census into the store: new → PROPOSED; a person's decision stands. */
export function mergeCensus(d: ProjectDirection, found: Candidate[], now = new Date()): { direction: ProjectDirection; added: number; changed: number } {
  const rules = d.rules.map((r) => ({ ...r }));
  const byBasis = new Map(rules.map((r) => [r.basis, r]));
  let next = rules.reduce((m, r) => Math.max(m, Number(/^d(\d+)$/.exec(r.id)?.[1] ?? 0)), 0);
  let added = 0, changed = 0;
  for (const c of found) {
    const was = byBasis.get(c.basis);
    if (!was) { rules.push({ ...c, id: `d${++next}`, status: "proposed" }); added++; continue; }
    if (was.status === "dropped") { was.stamp = c.stamp; continue; }
    if (was.status === "agreed") {
      delete was.missing;
      if (was.stamp !== c.stamp) { was.changed = true; changed++; }
      continue; // agreed wording stays as agreed
    }
    Object.assign(was, c);
  }
  const seen = new Set(found.map((c) => c.basis));
  for (const r of rules) if (!seen.has(r.basis) && r.status === "agreed") r.missing = true;
  return { direction: { version: "1", rules: rules.filter((r) => seen.has(r.basis) || r.status !== "proposed"), censusAt: now.toISOString() }, added, changed };
}

/** Which stored rules the code no longer says as stored (2026-10-20, live run:
 *  a census proposal read "52 files use fetch through lib/utils.ts" after the
 *  facts under it had been corrected to 4, and was offered for agreement as
 *  stored). `gone` = no census finds its basis now; `moved` = it does, with
 *  other facts (`now` is the current why). Dropped rules are not asked about. */
export function staleRules(d: ProjectDirection, found: Candidate[]): Map<string, { state: "gone" | "moved"; now?: string }> {
  const byBasis = new Map(found.map((c) => [c.basis, c]));
  const out = new Map<string, { state: "gone" | "moved"; now?: string }>();
  for (const r of d.rules) {
    if (r.status === "dropped") continue;
    const c = byBasis.get(r.basis);
    if (!c) out.set(r.id, { state: "gone" });
    else if (c.stamp !== r.stamp) out.set(r.id, { state: "moved", now: c.why });
  }
  return out;
}

/** A person agrees to or drops a rule. Agreeing re-reads it: `changed` clears.
 *  With `found` (the census now), a PROPOSED rule whose facts have moved or
 *  gone is not agreed: what a person agrees to is what the code says today. */
export function decideRule(d: ProjectDirection, id: string, decision: "agree" | "drop", by: string, now = new Date(), found?: Candidate[], via?: "pane" | "viewer" | "terminal" | "autonomous"): string | null {
  const r = d.rules.find((x) => x.id === id);
  if (!r) return `no direction rule ${id}`;
  if (decision === "agree" && found && r.status === "proposed") {
    const s = staleRules({ ...d, rules: [r] }, found).get(id);
    if (s) return `${id} was read from the code as it was at the census, and ${s.state === "gone" ? "the code no longer shows it" : `its facts have moved (now: ${s.now})`} — re-run the census (zero tokens) and read it again before agreeing`;
  }
  r.status = decision === "agree" ? "agreed" : "dropped";
  r.decided = { by, at: now.toISOString(), ...(via ? { via } : {}) };
  delete r.changed;
  return null;
}

/** 2026-10-20 — what Claude is told about an agreed rule: its own switches,
 *  merged with what it had (`fallback`, the legacy mode's meaning). A rule
 *  nothing checks cannot be explained when a check fires. */
export function setRuleDelivery(d: ProjectDirection, id: string, patch: { upfront?: unknown; onCheck?: unknown }, fallback: { upfront: boolean; onCheck: boolean }): string | null {
  const r = d.rules.find((x) => x.id === id);
  if (!r) return `no direction rule ${id}`;
  if (r.status !== "agreed") return `${id} is ${r.status} — agree it first`;
  if (patch.onCheck === true && !r.check) return `${id} has no check, so nothing can fire it — it can only be told up front`;
  // what it had, with the why switch off where nothing checks it
  const had = r.delivery ?? fallback;
  const was = { upfront: had.upfront, onCheck: had.onCheck && !!r.check };
  const next = { upfront: typeof patch.upfront === "boolean" ? patch.upfront : was.upfront, onCheck: typeof patch.onCheck === "boolean" ? patch.onCheck : was.onCheck };
  r.delivery = next;
  return null;
}

/** The agreed rules about a thread's files (a rule with no files is about every thread). */
export function rulesFor(d: ProjectDirection, filesReached: readonly string[]): ProjectRule[] {
  const files = new Set(filesReached);
  return d.rules.filter((r) => r.status === "agreed" && (!r.files?.length || r.files.some((f) => files.has(f) || [...files].some((x) => x.startsWith(f.endsWith("/") ? f : `${f}/`)))));
}

export const ruleLine = (r: ProjectRule) => `- ${r.id}: ${r.text}${r.changed ? " (the facts moved since it was agreed)" : ""}`;
