// WHERE AN UNTRUSTED VALUE DOES HARM (moved out of dataflow.ts 2026-10-23):
// the shell, list-form exec, SQL-text and eval rules the pass started with,
// then the role table (src/shared/sink_roles.ts) for a URL requested, a path
// opened, markup rendered and a redirect's location. A call's sink, an
// assignment target's (`el.innerHTML = …`) and a component's children (a
// markdown component's text) are each asked here.

import { SINK_ROWS, ROLE_CLEANERS, type SinkRole, type SinkRow } from "../shared/sink_roles.ts";
import { importsSatisfy } from "../shared/caller_trust.ts";
import type { Lang } from "./dataflow_text.ts";

export type SinkKind = "command" | "argument" | "sql" | "code" | "egress" | "path" | "markup" | "redirect";

/** The role each kind of finding is, in the vocabulary specs use. */
export const KIND_ROLE: Record<SinkKind, SinkRole> = {
  command: "shell-command", argument: "exec-args", sql: "sql-text", code: "eval",
  egress: "egress-url", path: "fs-path", markup: "render-markup", redirect: "redirect-location",
};
const ROLE_KIND: Partial<Record<SinkRole, SinkKind>> = Object.fromEntries(Object.entries(KIND_ROLE).map(([k, r]) => [r, k as SinkKind]));

export type SinkArg = number | "any" | "callee" | "value" | "children";
export interface SinkHit { kind: SinkKind; argIndex: SinkArg; row?: SinkRow }

interface SinkNode { funcName?: string; callTarget?: string; args?: string[]; effectKind?: string; name?: string; jsx?: boolean }

/** The rules that predate the table: a shell string, list-form exec, SQL query text, eval. */
function builtinSink(n: SinkNode, lang: Lang, shellImports: ReadonlySet<string>): SinkHit | null {
  const callee = (n.funcName ?? n.callTarget ?? "").trim();
  if (!callee) return null;
  const last = callee.split(".").pop() ?? callee;
  const args = n.args ?? [];
  const shellTrue = args.some((a) => /^shell\s*=\s*True$|shell\s*:\s*true/.test(a.replace(/\s+/g, " ")));
  if (lang === "python") {
    if (/^(os\.system|os\.popen|commands\.getoutput|subprocess\.getoutput|subprocess\.getstatusoutput)$/.test(callee)) return { kind: "command", argIndex: 0 };
    if (/^subprocess\.(run|call|check_call|check_output|Popen)$/.test(callee)) return { kind: shellTrue ? "command" : "argument", argIndex: 0 };
    if (/^(eval|exec|compile)$/.test(callee)) return { kind: "code", argIndex: 0 };
  }
  if (lang === "jsts") {
    // `exec(cmd)` / `child_process.execSync(cmd)` — never `regex.exec(s)` or a
    // database's `db.exec(sql)`, which only share the name.
    // A BARE name counts only when the file imports it from child_process:
    // `/re/.exec(s)` reaches the IR as a bare `exec` (the regex literal is
    // not a receiver name), and that one false positive was found on
    // a real codebase before this rule existed.
    if (/^(child_process|cp|childProcess)\.(exec|execSync)$/.test(callee) || (/^(exec|execSync)$/.test(callee) && shellImports.has(callee))) return { kind: "command", argIndex: 0 };
    if (/^(child_process|cp|childProcess)\.(spawn|spawnSync|execFile|execFileSync)$/.test(callee) || (/^(spawn|spawnSync|execFile|execFileSync)$/.test(callee) && shellImports.has(callee))) return { kind: shellTrue ? "command" : "argument", argIndex: "any" };
    if (/^eval$|^(new )?Function$/.test(callee)) return { kind: "code", argIndex: 0 };
    if (/\$(queryRawUnsafe|executeRawUnsafe)$/.test(callee)) return { kind: "sql", argIndex: 0 };
  }
  if (lang === "bash") {
    if (callee === "eval") return { kind: "code", argIndex: "any" };
    if (/^(sh|bash|zsh)$/.test(callee) && args.includes("-c")) return { kind: "command", argIndex: args.indexOf("-c") + 1 };
    if (/^\$\{?\w+\}?$|^"\$\{?\w+\}?"$/.test(callee)) return { kind: "command", argIndex: "callee" };
    if (callee === "psql" && (args.includes("-c") || args.includes("--command"))) return { kind: "sql", argIndex: Math.max(args.indexOf("-c"), args.indexOf("--command")) + 1 };
    if (callee === "mysql" && args.includes("-e")) return { kind: "sql", argIndex: args.indexOf("-e") + 1 };
  }
  // SQL: the query text of a database call the IR marked db, or a well-known
  // query method on any receiver. A value passed separately is parameterised.
  if (/^(execute|executemany|executescript|query|raw|prepare|queryRaw)$/.test(last) && (n.effectKind === "db" || /(cursor|conn|connection|db|database|session|client|pool|knex|sql)\b/i.test(callee))) {
    return { kind: "sql", argIndex: 0 };
  }
  return null;
}

function rowHit(row: SinkRow): SinkHit | null {
  const kind = ROLE_KIND[row.role];
  return kind ? { kind, argIndex: row.arg, row } : null;
}

/** A call's sink: the built-in rules first, then the role rows the file's imports admit. */
export function sinkOf(n: SinkNode, lang: Lang, shellImports: ReadonlySet<string> = new Set(), imported: ReadonlySet<string> = new Set(), rows: readonly SinkRow[] = SINK_ROWS): SinkHit | null {
  const builtin = builtinSink(n, lang, shellImports);
  if (builtin) return builtin;
  const callee = (n.funcName ?? n.callTarget ?? "").trim();
  if (!callee || n.jsx) return null;
  for (const row of rows) {
    if (row.lang !== lang || !row.callee || !row.callee.test(callee)) continue;
    if (!importsSatisfy(row.imports ?? [], imported)) continue;
    if (row.safeWhen && (n.args ?? []).some((a) => row.safeWhen!.test(a))) continue;
    const hit = rowHit(row);
    if (hit) return hit;
  }
  return null;
}

/** An assignment whose TARGET is the sink: `el.innerHTML = html`. */
export function targetSinkOf(n: SinkNode, lang: Lang, imported: ReadonlySet<string>, rows: readonly SinkRow[] = SINK_ROWS): SinkHit | null {
  const target = (n.name ?? "").trim();
  if (!target) return null;
  for (const row of rows) {
    if (row.lang === lang && row.target?.test(target) && importsSatisfy(row.imports ?? [], imported)) return rowHit(row);
  }
  return null;
}

/** A component whose children are rendered as markup: `<ReactMarkdown>{text}</…>`. */
export function jsxSinkOf(n: SinkNode, lang: Lang, imported: ReadonlySet<string>, rows: readonly SinkRow[] = SINK_ROWS): SinkHit | null {
  if (!n.jsx) return null;
  const tag = (n.funcName ?? "").trim();
  for (const row of rows) {
    if (row.lang !== lang || !row.jsx?.test(tag) || !importsSatisfy(row.imports ?? [], imported)) continue;
    if (row.safeWhen && (n.args ?? []).some((a) => row.safeWhen!.test(a))) continue;
    return rowHit(row);
  }
  return null;
}

/** The roles a piece of code makes a value safe for (its cleaners). */
export function cleanedFor(code: string): SinkRole[] {
  return (Object.entries(ROLE_CLEANERS) as Array<[SinkRole, RegExp]>).filter(([, re]) => re.test(code)).map(([role]) => role);
}
