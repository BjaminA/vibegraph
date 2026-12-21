// WHAT A PASS COULD NOT SEE (2026-11-04, the verdict audit:
// reviews/verdict-audit/AUDIT.md, on the bench-pilot branch).
//
// A verb's universal claim ("only these files import X", "every caller of T
// also calls G") passes on what the IR holds. A file the parser could not read,
// or read only partly, holds nothing, and its silence read as evidence: every
// verb that reads the IR had this, none checked. One gate here, after the verb,
// turns such a pass into `unverifiable`, naming the files.
//
// - Only a PASS moves. A violation found in what was read stands.
// - Only a file that could hold what the rule is about: one whose IR language
//   is a language the rule's names occur in (a bash script cut short says
//   nothing about a Python import). A file that failed outright has no IR and
//   no language, so it counts for every rule.
// - Unread = failed to parse (`parseErrors`, when the caller has them) or read
//   partly (`degraded` on the IR). A file the walk left out by its own rule (an
//   ignored folder, a `.js` file nothing admits) is outside the analysed
//   project by decision, and is not counted; the coverage ledger names those.
// - Rules that read records, declarations, a change set or a command's exit
//   status are not gated: they do not read the IR.
// - A LAYER rule is about the imports its own files make (2026-12-21, field
//   report: a layer over one engine header went unverifiable over 64 partly
//   read files, unrelated plugins among them). Only an unread file IN the layer
//   could hide one of its imports; an import into a file that was not read is
//   the layer check's own business (it counts an unresolved one apart).

import type { FileCoverage, UnreadFile } from "./read_status.ts";
import { isTestFile, pathAllowed } from "../shared/path_match.ts";
export { unreadFiles, type UnreadFile } from "./read_status.ts";

interface IrLike {
  language?: string;
  nodes?: Array<{ type?: string; name?: string; module?: string; names?: string[]; funcName?: string; callTarget?: string }>;
}

/** The verbs whose verdict is read from the IR. */
const READS_IR = new Set([
  "callers-only", "calls-through", "import-only", "payload-keys", "layer", "single-writer", "always-with",
  "id-scheme", "precedes", "generated-by", "env-declared", "role-only", "writers-only", "runs-through",
  "broker-allows", "guards", "not-in-loop", "handles-failure", "annotated", "stack-policy",
]);

/** The rule's fields that name code (functions, tools), and those that name files. */
const NAME_KEYS = ["target", "through", "guard", "with", "tool", "before", "producers", "functions"];
const FILE_KEYS = ["files", "by", "scripts", "outputs", "inputs"];
/** Rules whose `files` says where something is allowed, not what the rule is about. */
const ALLOW_LIST_RULES = new Set(["import-only", "callers-only", "role-only"]);

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);
const bare = (name: string) => name.replace(/^\*\./, "").split(/[.:]/).pop() ?? name;

/** The languages the rule's names occur in, or null when it names nothing the IR can place (then every language counts). */
export function ruleLanguages(files: Record<string, unknown>, clause: Record<string, unknown>): Set<string> | null {
  const names = new Set(NAME_KEYS.flatMap((k) => list(clause[k])).map(bare).filter(Boolean));
  // 2026-11-20: for these rules `files` is the ALLOW-LIST (where the thing is
  // permitted), not what the rule is about. Its folders' languages were counted,
  // so a shell script under an allowed folder blocked a rule about an npm
  // package. The rule's languages come from where its tool or target occurs; a
  // rule that names nothing the IR places (role-only) still counts every language.
  const fileKeys = ALLOW_LIST_RULES.has(String(clause.rule)) ? FILE_KEYS.filter((k) => k !== "files") : FILE_KEYS;
  const paths = fileKeys.flatMap((k) => list(clause[k])).filter((p) => /[/.]/.test(p));
  const tool = typeof clause.tool === "string" ? clause.tool.replace(/^node:/, "") : null;
  const langs = new Set<string>();
  for (const [file, raw] of Object.entries(files)) {
    const ir = raw as IrLike;
    if (!ir.language) continue;
    if (paths.some((p) => file === p || file.startsWith(p.endsWith("/") ? p : `${p}/`) || (p.includes("*") && globMatch(p, file)))) { langs.add(ir.language); continue; }
    for (const n of ir.nodes ?? []) {
      const said = [n.name, n.funcName, n.callTarget, ...(n.names ?? []).map((x) => x.split(" as ")[0].trim())]
        .filter((x): x is string => typeof x === "string").map(bare);
      const mod = typeof n.module === "string" ? n.module.replace(/^node:/, "") : null;
      const imports = tool && mod !== null && (mod === tool || mod.startsWith(`${tool}.`) || mod.startsWith(`${tool}/`));
      if (imports || said.some((s) => names.has(s))) { langs.add(ir.language); break; }
    }
  }
  return langs.size ? langs : null;
}

function globMatch(glob: string, file: string): boolean {
  const rx = new RegExp(`^${glob.split("**").map((part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")).join(".*")}$`);
  return rx.test(file);
}

/** The files a pass of this rule could not see, or [] when it is not gated or none apply.
 *  `within`: a verdict read from only these files (a thread's walk, the files a
 *  rule is stated for); only an unread file among them counts. Otherwise the
 *  claim is project-wide and an unread file in one of the rule's languages counts. */
export function coverageGap(files: Record<string, unknown>, unread: readonly UnreadFile[], rule: string, clause: unknown, within?: readonly string[]): UnreadFile[] {
  if (!unread.length || !READS_IR.has(rule) || !clause || typeof clause !== "object") return [];
  if (within?.length) { const w = new Set(within); return unread.filter((u) => w.has(u.file)); }
  const c = clause as Record<string, unknown>;
  if (rule === "layer" && Array.isArray(c.files) && c.files.length && c.files.every((f) => typeof f === "string")) {
    const files = c.files as string[];
    return unread.filter((u) => pathAllowed(u.file, files) && !(c.allowTests === true && isTestFile(u.file)));
  }
  const langs = ruleLanguages(files, clause as Record<string, unknown>);
  return unread.filter((u) => !langs || u.language === null || langs.has(u.language));
}

/** The reason a gated pass now gives. */
export function gapReason(reason: string, gap: readonly UnreadFile[]): string {
  const shown = gap.slice(0, 4).map((u) => `${u.file} (${u.why})`).join(", ");
  return `${reason}; but ${gap.length} file(s) that could hold what this rule is about were not fully read: ${shown}${gap.length > 4 ? `, +${gap.length - 4} more` : ""}. NOT treated as satisfied.`;
}

/** The facts a verb's own dispatch reads coverage from (h004). */
export interface CoverageFacts {
  coverage?: FileCoverage;
  irFiles?: Record<string, unknown>;
  entryPointId?: string;
  scopeFiles?: readonly string[];
  threadOf?: (entryPointId: string) => { filesReached: readonly string[]; seed?: { file: string } } | null;
}

/** 2026-11-04 (h004): the files this verdict was read from, when it was read
 *  from only some. A stated-rule verb's claim is project-wide (none); a Run 1
 *  verb reads its stated files (`scope: "files"`) or the walk of the thread its
 *  facts name, as the evaluator gave them. */
export function verdictFiles(facts: CoverageFacts, clause: unknown, run1: boolean): readonly string[] | undefined {
  if (!run1) return undefined;
  if ((clause as { scope?: string })?.scope === "files" && facts.scopeFiles?.length) return facts.scopeFiles;
  const t = facts.entryPointId ? facts.threadOf?.(facts.entryPointId) : null;
  if (!t) return undefined;
  // a thread with no walk recorded reads its seed file (as the evaluator did)
  return t.filesReached.length ? t.filesReached : t.seed ? [t.seed.file] : undefined;
}

/** 2026-11-04 (h004): the verb's dispatch reads what was not read, on every
 *  path that builds facts (`check`, work-run pre-checks, the in-band edit
 *  check, `plan check`), not only in the evaluator. Only a pass moves. */
export function unreadGap(facts: CoverageFacts, rule: string, clause: unknown, run1 = false): UnreadFile[] {
  const unread = facts.coverage?.unread ?? [];
  if (!unread.length) return [];
  return coverageGap(facts.irFiles ?? {}, unread, rule, clause, verdictFiles(facts, clause, run1));
}
