// A drafted check must be about its rule (2026-10-30, a field review of rule
// drafting). "Archive before edit" was stored with `import-only git in
// archive.py`, and "no test touches the network" with `callers-only urlopen`
// in one file, which then failed on the project's own local-server test:
// checks whose operands the rule never names, or that fail on the code the
// rule was written about. Two tests, for any rule a model (an agent) states:
//
//   - RELEVANCE: the check's subject (the tool, the target, the role) is named
//     in the rule's text, its why or the sentence it cites, by name or, for a
//     tool, by its role's words ("network" for an http client); otherwise the
//     check is dropped and the rule kept as prose. A verb with no single
//     subject (a layer, a claim) is not tested.
//   - AGREEMENT: a check VIOLATED on arrival by more than a few sites, or by a
//     site outside the rule's own files, is not stored as the rule's check; it
//     is proposed on the rule for a person to accept (the census's principle:
//     never a check that fails on the code it was drafted from).
//
// A person's own `constraints add` is not tested: they read what they state.

import { classifyTool } from "../shared/stack_taxonomy.ts";

/** A tool's role when no stack index is at hand: the first language's table that knows it. */
export function roleOfTool(tool: string): string | null {
  for (const lang of ["python", "jsts", "bash", "rust", "cpp"]) {
    const { role } = classifyTool(lang, tool);
    if (role && role !== "unknown") return role;
  }
  return null;
}

/** offenders a drafted check may have and still be stored with its rule */
export const MAX_DRAFT_OFFENDERS = 3;

/** the fields that name a check's subject, by verb family */
const SUBJECT_FIELDS = ["tool", "target", "through", "guard", "role", "before", "with", "funnel", "broker"] as const;

/** words a rule uses for what a tool of this role does */
const ROLE_WORDS: Record<string, string[]> = {
  "http-client": ["http", "https", "network", "request", "requests", "url", "fetch", "download", "web", "api", "online", "internet"],
  "model-api": ["model", "llm", "ai", "prompt", "completion"],
  platform: ["platform", "network", "service"],
  db: ["database", "db", "sql", "query", "queries", "table", "tables"],
  cache: ["cache", "cached"],
  queue: ["queue", "message", "messages", "publish", "subscribe", "event", "events"],
  process: ["subprocess", "command", "commands", "shell", "process", "processes", "run", "runs", "exec", "spawn"],
  remote: ["remote", "ssh", "host", "server", "push", "deploy", "git", "repository"],
  cloud: ["cloud", "bucket", "storage", "s3"],
  "web-framework": ["route", "routes", "endpoint", "endpoints", "server", "request", "requests"],
  test: ["test", "tests", "testing"],
};

/** a word and its singular (`posts` names `post`) */
const words = (text: string): Set<string> =>
  new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).flatMap((w) => (w.length > 3 && w.endsWith("s") ? [w, w.slice(0, -1)] : [w])));

/** `requests.post` → [requests, post]; `net/http.py` → [net, http]; `insert_readings` → [insert_readings, insert, readings] */
function namesOf(operand: string): string[] {
  const parts = operand.replace(/\.(py|pyi|ts|tsx|js|jsx|mjs|cjs|sh|bash|rs|c|cc|cpp|cxx|h|hpp)$/i, "").split(/[.:/\\]+/).filter(Boolean);
  const out = new Set<string>();
  for (const p of parts) {
    out.add(p.toLowerCase());
    for (const w of p.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[_\s-]+/)) if (w.length > 2) out.add(w.toLowerCase());
  }
  return [...out];
}

/** A reason the check is not about its rule, or null when it is (or cannot be told). */
export function irrelevantCheck(
  check: Record<string, unknown>,
  texts: ReadonlyArray<string | null | undefined>,
  roleOf?: (tool: string) => string | null | undefined,
): string | null {
  const subjects = SUBJECT_FIELDS.map((f) => check[f]).filter((v): v is string => typeof v === "string" && !!v.trim());
  if (!subjects.length) return null;
  const said = words(texts.filter(Boolean).join(" "));
  for (const s of subjects) {
    if (namesOf(s).some((n) => said.has(n))) return null;
    // `urllib.request.urlopen` is a call into urllib: the head's role counts
    const roles = check.role === s ? [s] : [roleOf?.(s), roleOf?.(s.split(/[.:/]/)[0])];
    if (roles.some((role) => role && (ROLE_WORDS[role] ?? []).some((w) => said.has(w)))) return null;
  }
  return `its check is about ${subjects.join(" / ")}, which the rule never names`;
}

/** The file an offender names (`app.py:module/f.fn/x.call`, `src/a.ts:41 …`). */
const offenderFile = (o: string): string => String(o).split(/[:\s]/)[0];

/** A reason a VIOLATED drafted check waits for a person rather than being
 *  stored, or null when it may be stored with its rule. */
export function violationNeedsReview(offenders: ReadonlyArray<string>, scopeFiles?: ReadonlyArray<string>): string | null {
  if (offenders.length > MAX_DRAFT_OFFENDERS) return `${offenders.length} sites already break it`;
  if (scopeFiles?.length) {
    const inScope = (f: string) => scopeFiles.some((s) => (s.endsWith("/") ? f.startsWith(s) : f === s));
    const outside = offenders.map(offenderFile).filter((f) => f && !inScope(f));
    if (outside.length) return `it fails outside the rule's own files (${[...new Set(outside)].slice(0, 2).join(", ")})`;
  }
  return null;
}
