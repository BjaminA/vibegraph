// What a DRAFT's items are, before they enter the plan (2026-12-04, plan
// feedback 2 and 6). Zero tokens, deterministic, after the citation gate:
//
//   - a database or cache a model drafted as a PROCESS lands as the STORE it
//     is (`plan check` used to tell the person to convert what the draft had
//     just made); boundaries to it keep their id, a thread that named it as its
//     process stops naming it, and the store is reached through the planned
//     tool for it, so one Postgres is one node, not a process and a tool;
//   - a rule or question with no `about` that names planned items by id is
//     placed on them, so the map shows it where it applies, not as "whole
//     project". A name match, said as one: the person can move it.

import type { Plan } from "../shared/plan_types.ts";
import type { PlanOp } from "./plan_ops.ts";

const STORE_KIND: Record<string, string> = { db: "database", cache: "cache" };

type AddOp = Extract<PlanOp, { op: "add" }>;
const isAdd = (o: PlanOp): o is AddOp => o.op === "add";

export function draftAsStores(plan: Plan, ops: PlanOp[]): { ops: PlanOp[]; notes: string[] } {
  const notes: string[] = [];
  const tools = [
    ...plan.stack.filter((t) => t.status !== "dropped").map((t) => ({ tool: t.tool, role: t.role as string })),
    ...ops.filter(isAdd).filter((o) => o.section === "stack").map((o) => ({ tool: String(o.item.tool ?? ""), role: String(o.item.role ?? "") })),
  ].filter((t) => t.tool);
  const converted = new Set<string>();
  const out: PlanOp[] = ops.map((o) => {
    if (!isAdd(o) || o.section !== "processes" || !STORE_KIND[String(o.item.kind)]) return o;
    const { kind, at, host, runsAs: _r, entryPoints: _e, uses: _u, ...rest } = o.item as Record<string, unknown>;
    const words = `${String(rest.id ?? "")} ${String(rest.label ?? "")}`.toLowerCase();
    const sameRole = tools.filter((t) => t.role === kind);
    const named = sameRole.filter((t) => words.includes(t.tool.toLowerCase()));
    // a tool already in the plan and re-added by the draft is one tool
    const through = [...new Set((named.length ? named : sameRole).map((t) => t.tool))].slice(0, 6);
    const reachedThrough = through.length ? through : [String(rest.id)];
    converted.add(String(rest.id));
    notes.push(`${String(rest.id)} was drafted as a ${String(kind)} process; it is a store (${STORE_KIND[String(kind)]}, reached through ${reachedThrough.join(", ")})${at || host ? ` — where it runs (${String(host ?? at)}) is not a store field: say it in an open question` : ""}`);
    return { op: "add", section: "stores", item: { ...rest, kind: STORE_KIND[String(kind)], reachedThrough } };
  });
  if (!converted.size) return { ops, notes };
  // what named the store as a PROCESS names it no longer
  for (const o of out) {
    if (!isAdd(o)) continue;
    if (o.section === "threads" && converted.has(String(o.item.process))) { const { process: _p, ...it } = o.item; o.item = it; }
    if (o.section === "stack" && Array.isArray(o.item.usedBy)) {
      const users = (o.item.usedBy as string[]).filter((u) => !converted.has(u));
      o.item = users.length ? { ...o.item, usedBy: users } : (({ usedBy: _u, ...it }) => it)(o.item);
    }
  }
  return { ops: out, notes };
}

/** Place a rule or question with no `about` on the planned items its text names by id. */
export function fillAbout(plan: Plan, ops: PlanOp[]): PlanOp[] {
  const ids = new Set<string>([
    ...plan.processes.map((p) => p.id), ...plan.boundaries.map((b) => b.id), ...plan.stack.map((t) => t.tool),
    ...(plan.stores ?? []).map((s) => s.id), ...plan.threads.map((t) => t.id),
  ]);
  for (const o of ops) if (isAdd(o) && ["processes", "boundaries", "stores", "threads"].includes(o.section) && typeof o.item.id === "string") ids.add(o.item.id);
  for (const o of ops) if (isAdd(o) && o.section === "stack" && typeof o.item.tool === "string") ids.add(o.item.tool);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const named = (text: string) => [...ids].filter((id) => id.length >= 2 && new RegExp(`(?<![\\w-])${esc(id)}(?![\\w-])`, "i").test(text)).slice(0, 8);
  return ops.map((o) => {
    if (!isAdd(o) || (o.section !== "policies" && o.section !== "open") || o.item.about !== undefined) return o;
    const on = named(String(o.item.text ?? ""));
    return on.length ? { ...o, item: { ...o.item, about: on.length === 1 ? on[0] : on } } : o;
  });
}
