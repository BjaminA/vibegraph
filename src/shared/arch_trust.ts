// The stated trust zones of a map, and the edges that cross two of them with
// nothing to show for it (PLAN-M-EXPLAIN E4, the edge grammar's one alarm).
// Moved from arch_plan.ts, where the plan overlay already asked "does this
// boundary cross two stated trust zones?"; the map's own edges now ask too.
// Pure and webview-safe.

import type { ArchModelRecord } from "./protocol";

export const TRUST_KINDS = new Set(["trust", "zone"]);

/** box id → the label of the stated trust zone that holds it (innermost member first found). */
export function trustZones(model: Pick<ArchModelRecord, "groups"> | null, opts: { proposed?: boolean } = {}): Map<string, string> {
  const out = new Map<string, string>();
  if (!model) return out;
  const byId = new Map(model.groups.map((g) => [g.id, g]));
  const cover = (gid: string, seen = new Set<string>()): string[] => {
    if (seen.has(gid)) return [];
    seen.add(gid);
    return (byId.get(gid)?.wraps ?? []).flatMap((w) => (byId.has(w) ? cover(w, seen) : [w]));
  };
  // a proposed group is a model's draft, not a person's statement: no alarm
  // rests on it (the plan overlay, which only says "crosses", asks for both)
  for (const g of model.groups) if (TRUST_KINDS.has(g.kind) && (opts.proposed || g.source !== "proposed")) for (const n of cover(g.id)) if (!out.has(n)) out.set(n, g.label);
  return out;
}

/**
 * Each edge between two stated trust zones that shows no check and no proven
 * encryption carries an alarm saying which zones it crosses. An edge whose
 * protection is unknown is not proven encrypted: it alarms. An edge with no
 * channels (one no call site describes) is left alone: nothing was read.
 */
export function withTrustAlarms(model: ArchModelRecord): ArchModelRecord {
  const zones = trustZones(model);
  if (!zones.size) return model;
  let changed = false;
  const edges = model.edges.map((e) => {
    const c = e.channels;
    const a = zones.get(e.from), b = zones.get(e.to);
    if (!c || !a || !b || a === b) return e;
    const enc = c.protection?.value === "tls" || c.protection?.value === "mtls";
    if (c.checks.length || enc) return e;
    changed = true;
    const how = c.protection ? `encryption ${c.protection.value === "none" ? "none" : "not known"}` : "no network check applies";
    return { ...e, channels: { ...c, alarm: `crosses the stated trust zones ${a} → ${b} with no check the code shows (${how})` } };
  });
  return changed ? { ...model, edges } : model;
}
