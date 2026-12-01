// `runs-through` (2026-10-28, from a field review: a dispatcher metered paid
// OCR scripts by a literal table of target:script entries, and an MCP tool ran
// the same script straight through its orchestrator, so the charge was never
// made). The rule names the protected scripts (a list, or a literal table whose
// keys name them: `[target:rel/script.sh]=…`, the part after `:` taken) and the
// dispatcher that must run them, optionally the names it must be run as (its
// metered tier). Every chain of command, tool and HTTP hops into a protected
// script's entry point is followed back, up to six hops; a chain PASSES when
// the dispatcher's entry point is on it, or when a thread on it hops to the
// dispatcher (by one of those names), which is how a page hands the dispatcher
// a script to run. A chain that reaches an entry point nothing runs with
// neither is a BYPASS, violated with the first hop's file and line.
// Said, not decided: a thread that names the dispatcher is read as running the
// script through it; a hop the crossings do not make is not seen.
// A chain STARTS at the first entry point an outside caller drives (a route, a
// page, a tool: caller_trust.ts), so a smoke script that calls the tool is not
// its start; a test's hops are not followed; one bypass is said per call site.

import { isTestFile, pathAllowed } from "../shared/path_match.ts";
import { entryRow } from "../shared/caller_trust.ts";
import { passed, violated, type RuleResult } from "./check_result.ts";

export interface RunsThroughCheck {
  rule: "runs-through";
  /** the protected scripts, by path or path tail */
  scripts?: string[];
  /** or a literal table that lists them: its keys, `target:rel` read as `rel` */
  table?: { file: string; name: string };
  /** the dispatcher's file */
  through: string;
  /** the names it must be run as (its metered tier); any when absent */
  as?: string[];
}
export interface ExecHop { kind?: string; entryPointId: string; file: string; line?: number; callee?: string; path?: string; invokedAs?: string; targets: Array<{ entryPointId: string }> }
export interface ExecFacts {
  execGraph?: { entryPoints: ReadonlyArray<{ id: string; file?: string; kind?: string; framework?: string | null; metadata?: Record<string, unknown> }>; hops: readonly ExecHop[] };
  /** the IR, as the arch checks take it */
  irFiles?: Record<string, any>;
}
type Result = RuleResult; // the contract: check_result.ts

const MAX_HOPS = 6;
const strs = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === "string" && s.length > 0);

export function isRunsThroughCheck(c: Record<string, unknown>): boolean {
  if (c.rule !== "runs-through" || typeof c.through !== "string" || !c.through.trim()) return false;
  const t = c.table as Record<string, unknown> | undefined;
  const hasTable = t !== undefined && !!t && typeof t === "object" && typeof t.file === "string" && !!t.file && typeof t.name === "string" && !!t.name;
  if (c.scripts === undefined && !hasTable) return false;
  return (c.scripts === undefined || strs(c.scripts)) && (c.table === undefined || hasTable) && (c.as === undefined || strs(c.as));
}

/** The keys of a literal table: a shell array's `[key]=…` entries, a JS/TS or Python table's keys or values. */
export function tableKeys(irFiles: ExecFacts["irFiles"], file: string, name: string): string[] | null {
  const n = ((irFiles?.[file]?.nodes ?? []) as Array<Record<string, any>>).find((x) => x.type === "assignment" && x.name === name);
  if (!n) return null;
  const out: string[] = [];
  for (const a of (n.args ?? []) as string[]) {
    const m = /^\s*\[\s*["']?([^\]"']+?)["']?\s*\]\s*=/.exec(String(a));
    if (m) out.push(m[1]);
  }
  for (const r of (n.table?.rows ?? []) as Array<{ key?: string; value?: unknown }>) if (typeof r.key === "string") out.push(r.key);
  for (const v of (n.table?.values ?? []) as unknown[]) if (typeof v === "string") out.push(v);
  return out;
}

const tailMatches = (file: string, script: string) => file === script || file.endsWith(`/${script.replace(/^\.?\//, "")}`);

export function checkRunsThrough(facts: ExecFacts, c: RunsThroughCheck): Result {
  const g = facts.execGraph;
  if (!g) return { verdict: "unverifiable", reason: "no hop graph was supplied to this check. NOT treated as satisfied.", offenders: [] };
  let scripts = c.scripts ?? [];
  if (c.table) {
    const keys = tableKeys(facts.irFiles, c.table.file, c.table.name);
    if (!keys) return { verdict: "unverifiable", reason: `no literal \`${c.table.name}\` in ${c.table.file}. NOT treated as satisfied.`, offenders: [] };
    scripts = [...scripts, ...keys.map((k) => (k.includes(":") ? k.slice(k.indexOf(":") + 1) : k)).filter((k) => /\.\w+$/.test(k))];
  }
  const byFile = new Map<string, string[]>();
  for (const e of g.entryPoints) if (e.file) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e.id]);
  const dispatcher = new Set(g.entryPoints.filter((e) => e.file && pathAllowed(e.file, [c.through])).map((e) => e.id));
  if (!dispatcher.size) return { verdict: "unverifiable", reason: `no entry point is in ${c.through}, the dispatcher the rule names. NOT treated as satisfied.`, offenders: [] };
  const targets = g.entryPoints.filter((e) => e.file && scripts.some((s) => tailMatches(e.file!, s)));
  if (!targets.length) return { verdict: "unverifiable", reason: `none of the protected scripts (${scripts.slice(0, 4).join(", ")}${scripts.length > 4 ? ", …" : ""}) is an entry point VibeGraph found. NOT treated as satisfied.`, offenders: [] };
  // who runs each entry point, and which threads name the dispatcher
  const inbound = new Map<string, ExecHop[]>();
  const namesDispatcher = new Set<string>();
  for (const h of g.hops) {
    for (const t of h.targets) {
      if (t.entryPointId !== h.entryPointId) inbound.set(t.entryPointId, [...(inbound.get(t.entryPointId) ?? []), h]);
      if (dispatcher.has(t.entryPointId) && (!c.as?.length || (h.invokedAs && c.as.includes(h.invokedAs)))) namesDispatcher.add(h.entryPointId);
    }
  }
  const passes = (ep: string) => dispatcher.has(ep) || namesDispatcher.has(ep);
  const out = new Map<string, Set<string>>();
  const atSite = new Map<string, Set<string>>();
  for (const h of g.hops) for (const t of h.targets) {
    (out.get(h.entryPointId) ?? out.set(h.entryPointId, new Set()).get(h.entryPointId)!).add(t.entryPointId);
    const s = `${h.file}:${h.line ?? 0}`;
    (atSite.get(s) ?? atSite.set(s, new Set()).get(s)!).add(t.entryPointId);
  }
  /** a call that names which of an orchestrator's scripts it wants (`run(orch, "a/x.sh")`) runs only
   *  those: "named" when it names the next step, "assumed" when it names none of them, null when another */
  const runsVia = (h: ExecHop, mid: string, next: string | undefined): "named" | "assumed" | null => {
    if (!next) return "named";
    const picked = [...(atSite.get(`${h.file}:${h.line ?? 0}`) ?? [])].filter((x) => out.get(mid)?.has(x));
    return !picked.length ? "assumed" : picked.includes(next) ? "named" : null;
  };
  const byId = new Map(g.entryPoints.map((e) => [e.id, e]));
  const isTest = (ep: string) => { const e = byId.get(ep); return !e || e.kind === "test" || (!!e.file && isTestFile(e.file)); };
  /** where a chain starts: an entry point an outside caller drives */
  const outside = (ep: string) => { const e = byId.get(ep); return !!e && entryRow(e as never)?.trust === "untrusted"; };
  // one bypass per call site (the first hop), its shortest chain
  const bySite = new Map<string, { chain: string[]; first: ExecHop; definite: boolean }>();
  let chains = 0;
  for (const t of targets) {
    // back from the script; a chain stops at an outside caller's entry, or one nothing runs
    const walk = (ep: string, chain: string[], hops: ExecHop[], definite: boolean) => {
      if (passes(ep)) { chains++; return; }
      const raw = (inbound.get(ep) ?? []).filter((h) => !chain.includes(h.entryPointId) && h.entryPointId !== ep && !isTest(h.entryPointId));
      const ins = outside(ep) ? [] : raw.filter((h) => runsVia(h, ep, chain[0]) !== null);
      // every runner of `ep` asks it for another script: no chain from here
      if (!outside(ep) && raw.length && !ins.length && chain.length <= MAX_HOPS) return;
      if (!ins.length || chain.length > MAX_HOPS) {
        chains++;
        if (!hops.length) return;
        const site = `${hops[0].file}:${hops[0].line ?? 0}`;
        const seen = bySite.get(site);
        const better = !seen || (definite && !seen.definite) || (definite === seen.definite && (seen.chain.length > chain.length + 1 || (seen.chain.length === chain.length + 1 && outside(ep) && !outside(seen.chain[0]))));
        if (better) bySite.set(site, { chain: [ep, ...chain], first: hops[0], definite });
        return;
      }
      for (const h of ins) walk(h.entryPointId, [ep, ...chain], [h, ...hops], definite && runsVia(h, ep, chain[0]) === "named");
    };
    walk(t.id, [], [], true);
  }
  const bypass = [...bySite.values()].filter((b) => b.definite);
  const possible = [...bySite.values()].filter((b) => !b.definite);
  const via = c.as?.length ? ` as ${c.as.join(" or ")}` : "";
  const said = (bs: typeof bypass) => bs.slice(0, 4).map((b) => `${b.chain.join(" → ")} (first hop ${b.first.file}${b.first.line ? `:${b.first.line}` : ""})`).join("; ") + (bs.length > 4 ? "; …" : "");
  const maybe = possible.length ? ` ${possible.length} more chain(s) run an orchestrator that can run one, from a call that names none of its scripts: ${said(possible)}.` : "";
  if (bypass.length) {
    return violated(`${bypass.length} chain(s) run a protected script without ${c.through}${via}, every hop naming its next step: ${said(bypass)}.${maybe}`,
      [...new Set(bypass.map((b) => `${b.first.file}:${b.first.line ?? 0}`))], "chains of hops the crossings make, every hop naming its next step");
  }
  if (possible.length) return { verdict: "unverifiable", reason: `no chain is known to skip ${c.through}${via}, but${maybe.slice(0, -1)}. NOT treated as satisfied.`, offenders: [] };
  return passed(`every chain into ${targets.length} protected script(s) passes ${c.through}${via} (${chains} chain(s) followed, ${MAX_HOPS} hops deep); a hop the crossings do not make is not seen`,
    ["a hop the crossings do not make (a script run by a name the code computes)"]);
}

export function describeRunsThrough(c: RunsThroughCheck): string {
  return `every run of ${c.table ? `the scripts in ${c.table.name} (${c.table.file})` : (c.scripts ?? []).join(", ")} goes through ${c.through}${c.as?.length ? ` as ${c.as.join(" or ")}` : ""}`;
}
