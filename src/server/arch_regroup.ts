// RE-FORMING GROUPS FROM FACTS (2026-10-06, direction review M12). Ratified
// groups were a model's sentences: when the code grew three runtime processes
// no group held, the labels still named "3 of 17 identities" and a port the
// members did not use. A regroup reads only facts — the identity the code runs
// each process as (arch_identity.ts), the port it listens on, its package —
// and proposes groups whose LABELS are rebuilt from their members on every
// derive (`labelFrom: "facts"`, shared/arch_fact_label.ts), so a label can no
// longer outlive what it describes. Zero tokens.
//
//   identity   processes the code runs as the same ONE identity (and port)
//              form a group: "server · runs as $GATEWAY_USER · port 8080"
//   package    the rest, by package root, a box with several identities
//              included: "web app · 3 identities · package tools"
//
// It is a PROPOSAL in replace mode: ratifying it replaces the groups it was
// formed against (arch_store.ts). Gated like any proposal — a pending one is
// never replaced — and, over ratified groups, allowed only when they drifted
// from the code (arch_drift.ts) or a person forces it. A model may NAME the
// groups afterwards (opt-in, `architecture --propose`), never re-form them.
//
// 2026-11-03 (M-BINDINGS, a field review: "9 of 9 stated groups hold their
// boxes by id only, with no match rule"): a group keeps the FACT it was formed
// on as its membership, a `match` rule (runsAs + port, or the package root),
// not today's box ids, so a box renamed or added later joins it with no model.
// The rules are checked to give exactly the boxes the facts gave; a group whose
// rule would not is held by its ids, and the lines say so. Re-run over groups
// that are already these rules, it says so and proposes nothing: a refresh.

import type { ArchModelRecord, ArchNodeRecord } from "../shared/protocol.ts";
import { factLabel, identityOf, rootOf } from "../shared/arch_fact_label.ts";
import { describeRule, resolveMembers, type GroupRule } from "../shared/arch_rules.ts";
import { ratifiedAt, type ArchStore, type ProposedGroup } from "./arch_store.ts";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x";
/** a group as its membership: the rules and the ids it names */
const shape = (gs: ReadonlyArray<{ id: string; match?: GroupRule[]; wraps: string[] }>) => JSON.stringify(gs.map((g) => [g.id, g.match ?? null, [...g.wraps].sort()]).sort());

export function regroupFromFacts(derived: ArchModelRecord, store: ArchStore, opts: { force?: boolean; drifted?: boolean; now?: Date } = {}):
  { store?: ArchStore; groups: ProposedGroup[]; error?: string; lines: string[]; sizes?: Record<string, number> } {
  if (store.proposal) return { groups: [], error: "a proposal is already pending: ratify, modify or reject it first", lines: [] };
  const clusters = derived.nodes.filter((n) => n.kind === "cluster");
  if (!clusters.length) return { groups: [], error: "the map has no processes to group", lines: [] };
  const buckets = new Map<string, { kind: string; rule: GroupRule; members: ArchNodeRecord[] }>();
  for (const c of clusters) {
    const who = identityOf(c);
    const port = c.runtime?.port;
    const key = who ? `id:${who}|${port ?? ""}` : `pkg:${rootOf(c)}`;
    const rule: GroupRule = who ? { kind: "cluster", runsAs: [who], ...(port ? { port: [String(port)] } : {}) } : { kind: "cluster", rootPrefix: rootOf(c) === "." ? "" : rootOf(c) };
    const b = buckets.get(key) ?? { kind: who ? "account" : "process", rule, members: [] };
    b.members.push(c);
    buckets.set(key, b);
  }
  const groups: ProposedGroup[] = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, b]) => ({
    id: `facts-${slug(key)}`, kind: b.kind, label: factLabel(b.members), labelFrom: "facts" as const,
    wraps: [], match: [b.rule],
    evidence: [...new Set(b.members.flatMap((m) => [
      ...(m.identity?.slice(0, 1).map((i) => i.evidence) ?? []),
      ...(m.runtime?.port ? [`${m.label} listens on ${m.runtime.port}`] : []),
      ...(identityOf(m) ? [] : [`${m.label} is in package ${rootOf(m)} and the code shows no identity for it`]),
    ]))].slice(0, 8),
  }));
  // the rules must hold exactly the boxes the facts gave; a group whose rule would not is held by its ids
  const want = new Map([...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, b], i) => [groups[i].id, b.members.map((m) => m.id).sort()]));
  const got = resolveMembers(groups, derived);
  const pinned: string[] = [];
  for (const g of groups) {
    const have = (got.get(g.id)?.members ?? []).filter((m) => clusters.some((c) => c.id === m)).sort();
    if (JSON.stringify(have) === JSON.stringify(want.get(g.id))) continue;
    g.wraps = want.get(g.id)!;
    delete g.match;
    pinned.push(g.id);
  }
  // already these rules: nothing to change, forced or not
  if (store.groups.length && shape(store.groups) === shape(groups)) return { groups: [], error: "the stated groups already follow the facts: nothing to change", lines: [] };
  const r = ratifiedAt(store);
  if (r && !opts.force && !opts.drifted) return { groups: [], error: `the ratified groups (from ${r.model}) still match the code — nothing to regroup (a person may --force it)`, lines: [] };
  const replaced = store.groups.length;
  const next: ArchStore = {
    ...store,
    proposal: {
      at: (opts.now ?? new Date()).toISOString(), model: "facts (zero tokens)", groups, names: {}, refused: [], mode: "replace",
      narrative: `Re-formed from facts, no model: ${groups.length} group(s) by the identity the code runs each process as, then its package; each holds its boxes by that fact, so a box renamed or added later joins it; labels rebuilt from the members on every derive.${replaced ? ` Ratifying replaces the ${replaced} group(s) stated before.` : ""}`,
    },
  };
  const sizes = Object.fromEntries(groups.map((g) => [g.id, want.get(g.id)!.length]));
  const lines = [
    `regrouped from facts, PENDING in .vibegraph/architecture.json — no model, no tokens${replaced ? ` (ratifying replaces ${replaced} stated group(s))` : ""}:`,
    ...groups.map((g) => {
      const ids = want.get(g.id)!;
      return `  ${g.label}  [${ids.length}: ${ids.map((w) => clusters.find((c) => c.id === w)?.label ?? w).slice(0, 6).join(", ")}${ids.length > 6 ? ", …" : ""}]  ${g.match ? `held by: ${g.match.map(describeRule).join("; ")}` : "held by its ids: no rule gives exactly these boxes"}`;
    }),
    ...(pinned.length ? [`${pinned.length} group(s) held by id, since their rule would take other boxes too: ${pinned.join(", ")}`] : []),
    "decide it: --ratify makes it stated (the inbox too), --reject drops it",
  ];
  return { store: next, groups, lines, sizes };
}
