// Checks a rule could carry instead of one that no longer reads (2026-10-26,
// from field use: a planned rule's check named a package the new code never
// imported, because the stage reached the native layer through a global, so the
// check would read UNVERIFIABLE for ever while the code kept the rule; the
// person found it only because a reviewer read the stage's choices). Zero
// tokens, from the IR: a method called only from the rule's files becomes a
// `callers-only` check on them, a third-party package imported only there an
// `import-only` one. Each is dry-run through the same evaluator `check` uses and
// kept only when it passes. A candidate, never a change: a person picks one.

import { checkConstraint, describeCheck, type CheckFacts, type ConstraintCheck } from "./constraint_grammar.ts";
import { pathAllowed } from "../shared/path_match.ts";
import type { CheckCandidate } from "../shared/run_summary_wire.ts";

/** Methods too common to say anything about who may call them. */
const COMMON = new Set([
  "get", "set", "has", "then", "catch", "finally", "map", "filter", "push", "pop", "join", "split", "log", "error", "warn", "info", "debug",
  "toString", "json", "text", "send", "emit", "call", "apply", "bind", "find", "includes", "keys", "values", "entries", "forEach", "reduce",
  "slice", "trim", "replace", "test", "exec", "parse", "stringify", "resolve", "reject", "close", "open", "write", "read", "start", "stop",
  "next", "delete", "clear", "update", "create", "remove", "load", "render", "fetch", "query", "sort", "concat", "assign", "freeze",
]);

/** Up to `limit` passing checks scoped to `scope` (folders, files or globs). */
export function candidateChecks(facts: CheckFacts, scope: readonly string[], opts: { thirdParty?: (tool: string) => boolean; limit?: number } = {}): CheckCandidate[] {
  if (!scope.length) return [];
  const inScope = (f: string) => pathAllowed(f, scope);
  const found: Array<{ check: ConstraintCheck; weight: number }> = [];
  const tally = new Map<string, { inside: number; outside: number }>();
  for (const c of facts.externalCalls ?? []) {
    const m = (c.full ?? c.label).replace(/\(.*$/, "").split(".").pop() ?? "";
    if (!/^[A-Za-z_$][\w$]*$/.test(m) || m.length < 5 || COMMON.has(m)) continue;
    const t = tally.get(m) ?? { inside: 0, outside: 0 };
    if (inScope(c.file)) t.inside++; else t.outside++;
    tally.set(m, t);
  }
  for (const [m, t] of tally) if (t.inside && !t.outside) found.push({ check: { rule: "callers-only", target: `*.${m}`, files: [...scope] }, weight: t.inside });
  const tools = new Map<string, { inside: number; outside: number }>();
  for (const [file, list] of Object.entries(facts.importsByFile)) {
    for (const tool of list) {
      if (opts.thirdParty && !opts.thirdParty(tool)) continue;
      const t = tools.get(tool) ?? { inside: 0, outside: 0 };
      if (inScope(file)) t.inside++; else t.outside++;
      tools.set(tool, t);
    }
  }
  for (const [tool, t] of tools) if (t.inside && !t.outside) found.push({ check: { rule: "import-only", tool, files: [...scope] }, weight: t.inside + 0.5 });
  return found
    .sort((a, b) => b.weight - a.weight)
    .filter((c) => checkConstraint(facts, c.check).verdict === "pass")
    .slice(0, opts.limit ?? 3)
    .map((c) => ({ check: c.check as unknown as Record<string, unknown>, described: describeCheck(c.check) }));
}
