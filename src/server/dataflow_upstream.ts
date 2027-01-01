// TRUST THAT CROSSES HOPS (2026-10-28, a field review): a script's argv is
// "whoever runs the command", an operator, until something else runs it. On
// the reviewed project a browser handed a script path to a command relay, a
// dispatcher ran an orchestrator, the orchestrator ran the script; the
// script's sinks were ranked as an operator's while developer smoke scripts,
// which nothing runs, ranked above them. For each finding whose input comes
// from an operator, this climbs the hops INTO its entry points:
//   - a crossing (crossings.ts) whose target is that entry: a command literal,
//     a tool name, an HTTP path, from another thread;
//   - a file that names the script as a command (discover_project.mjs puts
//     those files in the entry's `callers`);
// up to five hops, and adopts the first less-trusted caller it meets (the
// caller-trust table's row for that entry: a network client, a model). Found,
// the finding names that caller and the hops and keeps its severity. Not
// found, nothing less trusted than an operator reaches it: INFO.
// Said, not decided: a hop is the same path-shape or name join the crossings
// make, and a check made on the way (a dispatcher's allowlist) is not weighed.

import { entryRow, type CallerRow } from "../shared/caller_trust.ts";
import type { CrossingIndexRecord } from "../shared/protocol.ts";

export interface Upstream { caller: string; entry: string; via: string[] }
interface EntryLike { id: string; kind?: string; file?: string; framework?: string | null; metadata?: Record<string, unknown> }
interface FindingLike { severity: "high" | "review" | "info"; source: { trust?: string }; entryPointIds: string[]; upstream?: Upstream }

/** Which entry points' threads walk a place: any of `ids` in `file`, in thread
 *  order. The threads are read once, not once per finding (2026-12-29: 633
 *  findings over 2,348 threads). `files`: the only files that will be asked about. */
export function threadsWalking(
  threads: ReadonlyArray<{ entryPointId?: string | null; nodes?: Array<{ file?: string | null; irNodeId?: string | null }> }>,
  files: ReadonlySet<string>,
): (file: string, ids: ReadonlyArray<string | undefined>) => string[] {
  const at = new Map<string, Map<string, Set<number>>>();
  threads.forEach((t, i) => {
    if (!t.entryPointId) return;
    for (const n of t.nodes ?? []) {
      if (!n.file || !n.irNodeId || !files.has(n.file)) continue;
      const ids = at.get(n.file) ?? at.set(n.file, new Map()).get(n.file)!;
      (ids.get(n.irNodeId) ?? ids.set(n.irNodeId, new Set()).get(n.irNodeId)!).add(i);
    }
  });
  return (file, ids) => {
    const hit = new Set(ids.flatMap((id) => [...((id && at.get(file)?.get(id)) || [])]));
    return [...hit].sort((a, b) => a - b).map((i) => threads[i].entryPointId!);
  };
}

const MAX_HOPS = 5;

export function climbUpstream(findings: FindingLike[], entryPoints: readonly EntryLike[], crossings: Pick<CrossingIndexRecord, "all">, rows?: readonly CallerRow[]): void {
  const byId = new Map(entryPoints.map((e) => [e.id, e]));
  const inFile = new Map<string, string[]>();
  for (const e of entryPoints) if (e.file) inFile.set(e.file, [...(inFile.get(e.file) ?? []), e.id]);
  const inbound = new Map<string, Set<string>>();
  const add = (to: string, from: string) => { if (to !== from) (inbound.get(to) ?? inbound.set(to, new Set()).get(to)!).add(from); };
  for (const c of crossings.all) for (const t of c.targets ?? []) add(t.entryPointId, c.entryPointId);
  for (const e of entryPoints) {
    const callers = Array.isArray(e.metadata?.callers) ? (e.metadata!.callers as unknown[]).filter((x): x is string => typeof x === "string") : [];
    for (const f of callers) for (const up of inFile.get(f) ?? []) add(e.id, up);
  }
  const untrusted = (id: string) => {
    const e = byId.get(id);
    const r = e ? entryRow(e, rows) : null;
    return r?.trust === "untrusted" ? r.caller : null;
  };
  const memo = new Map<string, Upstream | null>();
  const climb = (start: string): Upstream | null => {
    if (memo.has(start)) return memo.get(start)!;
    let found: Upstream | null = null;
    const queue: string[][] = [[start]];
    const seen = new Set([start]);
    while (queue.length && !found) {
      const path = queue.shift()!;
      for (const up of [...(inbound.get(path[path.length - 1]) ?? [])].sort()) {
        if (seen.has(up)) continue;
        seen.add(up);
        const caller = untrusted(up);
        if (caller) { found = { caller, entry: up, via: [up, ...[...path].reverse()] }; break; }
        if (path.length < MAX_HOPS) queue.push([...path, up]);
      }
    }
    memo.set(start, found);
    return found;
  };
  for (const f of findings) {
    if (f.source.trust !== "operator") continue;
    const up = f.entryPointIds.map(climb).find(Boolean) ?? null;
    if (up) f.upstream = up;
    else f.severity = "info";
  }
}
