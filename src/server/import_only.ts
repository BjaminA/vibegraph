// `import-only` (M-GRAMMAR, 2026-09-10; moved out of constraint_grammar.ts on
// 2026-11-03): only these files may import a tool.
//
//   allowTests  every test file may import it too
//   runsIn      (2026-10-28) only importers that run there are held to the list
//   scope       (2026-10-30) "function": imported only inside the functions
//               that need it; a module-level import is an offender
//   symbols     (2026-11-03, M-BINDINGS, a field review: two rules guarding a
//               sign-in flow fired forever on files that imported OTHER names
//               from the same package, so they had to be widened, which
//               weakened them) only files importing one of these names are
//               held to the list. A file that binds the whole module (`* as
//               m`, a default, `const m = require(…)`) may use any of them:
//               unverifiable for that file, never a pass and never a violation.

import { pathAllowed, describeAllowList } from "../shared/path_match.ts";
import { modulesNamed } from "./check_targets.ts";
import { importsAtModuleLevel } from "./integrity_checks.ts";
import type { CheckFacts, CheckResult } from "./constraint_grammar.ts";
import { passed, violated } from "./check_result.ts";

// what an import-only pass never verifies (the contract: check_result.ts)
// 2026-11-29 (a field report): the first sentence alone read as if every load
// with a LITERAL name were followed. One form with a literal name is not.
const NOT_FOLLOWED = [
  "an import a file makes at run time with a computed name (`importlib`, a computed `import()`)",
  "a JavaScript load through a require function under another name (a renamed `createRequire`, or its result passed on before it is called)",
] as const;

export interface ImportOnlyCheck { rule: "import-only"; tool: string; files: string[]; allowTests?: boolean; runsIn?: "browser" | "server"; scope?: "function"; symbols?: string[] }

const strs = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === "string" && s.length > 0);

export function isImportOnlyCheck(c: Record<string, unknown>): boolean {
  return c.rule === "import-only" && typeof c.tool === "string" && !!c.tool && strs(c.files)
    && (c.allowTests === undefined || typeof c.allowTests === "boolean")
    && (c.runsIn === undefined || c.runsIn === "browser" || c.runsIn === "server")
    && (c.scope === undefined || c.scope === "function")
    // 2026-11-20 (bench h017): a symbol is a NAME imported from the tool. A module path
    // there (`"mcp.types"`) matched nothing and the check passed on nothing: refused.
    && (c.symbols === undefined || (strs(c.symbols) && (c.symbols as string[]).length > 0
      && (c.symbols as string[]).every((s) => /^[A-Za-z_$][\w$]*$/.test(s))));
}

type ImportNode = { id: string; type?: string; module?: string; names?: string[]; whole?: boolean; line?: number };

/** 2026-11-20 (bench h017): `node:async_hooks` and `async_hooks` are one module.
 *  A rule written as the code spells it read "no file imports it". */
const bare = (spec: string): string => spec.replace(/^node:/, "");

/** What a file imports from `tool`: the names, and whether it binds the whole module. */
function importedFrom(ir: { nodes?: ImportNode[] } | undefined, toolName: string): { names: string[]; whole: boolean; line: number | null } | null {
  const tool = bare(toolName);
  const ofTool = (spec: string) => { const s = bare(spec.split(" as ")[0].trim()); return s === tool || s.startsWith(`${tool}.`) || s.startsWith(`${tool}/`); };
  const nodes = (ir?.nodes ?? []).filter((n) => (n.type === "import_from" && ofTool(n.module ?? "")) || (n.type === "import" && (n.names ?? []).some(ofTool)));
  if (!nodes.length) return null;
  const names = nodes.filter((n) => n.type === "import_from").flatMap((n) => (n.names ?? []).map((x) => x.split(" as ")[0].trim()));
  const whole = nodes.some((n) => n.type === "import" || n.whole || (n.names ?? []).some((x) => x.startsWith("*") || x.startsWith("default as")));
  return { names, whole, line: nodes[0].line ?? null };
}

export function checkImportOnly(facts: CheckFacts, check: ImportOnlyCheck): CheckResult {
  // 2026-10-07 (field report) — a project module may be named plainly
  // (`collect` for tools/collect.py, imported as `from collect import …`):
  // the one project module it names stands for it.
  const importersOf = (tool: string) => Object.entries(facts.importsByFile)
    .filter(([, tools]) => tools.includes(tool) || tools.some((t) => bare(t) === bare(tool))).map(([file]) => file);
  let tool = check.tool;
  let importers = importersOf(tool);
  // 2026-10-28: scoped to where code runs: no placement known, no verdict
  const side = check.runsIn;
  if (side && !facts.runsIn) return { verdict: "unverifiable", reason: `where code runs is not known to this check, so \`${check.tool}\` in ${side} code cannot be told apart. NOT treated as satisfied.`, offenders: [] };
  if (check.symbols && !facts.irFiles) return { verdict: "unverifiable", reason: `which names each file imports from \`${check.tool}\` is not known to this check. NOT treated as satisfied.`, offenders: [] };
  const named = modulesNamed(facts, check.tool);
  if (importers.length === 0 && named.length === 1 && named[0].module !== tool) {
    tool = named[0].module;
    importers = importersOf(tool);
  }
  // 2026-11-20 (a false pass, found on a field project): the tool list above has
  // no entry for a PROJECT module a TypeScript file imports by a relative path
  // or an alias, so such a rule read "no file imports it at all" and passed.
  // The import graph knows those importers: they are counted too.
  const projectFile = named.length === 1 ? named[0].file : (facts.modules && check.tool in facts.modules ? check.tool : null);
  if (projectFile && facts.importEdges) {
    const viaGraph = facts.importEdges.filter((e) => e.to === projectFile && e.from !== projectFile).map((e) => e.from);
    importers = [...new Set([...importers, ...viaGraph])];
  }
  const spelled = tool === check.tool ? `\`${check.tool}\`` : `\`${check.tool}\` (the project module ${tool})`;
  const what = check.symbols ? `${check.symbols.map((s) => `\`${s}\``).join(", ")} from ${spelled}` : spelled;
  if (importers.length === 0) {
    // the module EXISTS and nothing imports it: the rule holds — that absence
    // is what it asks for. Only a module VibeGraph cannot find is unverifiable.
    if (named.length === 1) {
      return passed(`satisfied: ${spelled} exists (${named[0].file}) and no file outside ${describeAllowList(check.files, check.allowTests)} imports it — no file imports it at all`, NOT_FOLLOWED);
    }
    const alternatives = named.length > 1
      ? ` Several project modules are called that: ${named.map((m) => `\`${m.module}\``).join(", ")} — name one.`
      : suggestImport(facts, check.tool);
    return {
      verdict: "unverifiable",
      reason: `no file in the IR imports \`${check.tool}\` — the constraint may be about a `
        + `tool this project does not use yet.${alternatives} NOT treated as satisfied.`,
      offenders: [],
    };
  }
  // Files: exact, a folder (trailing /) or a glob; `allowTests` adds every test file.
  const runsThere = (f: string) => { const w = facts.runsIn?.[f]; return w === side || w === "both"; };
  const unplaced = side ? importers.filter((f) => !facts.runsIn?.[f]) : [];
  let held = side ? importers.filter(runsThere) : importers;
  // `symbols`: only the files that import one of them; one binding the whole module may use them
  const wholeFiles: string[] = [];
  let others = 0;
  if (check.symbols) {
    const want = new Set(check.symbols);
    held = held.filter((f) => {
      const got = importedFrom(facts.irFiles![f], tool);
      if (got?.names.some((n) => want.has(n))) return true;
      if (!got || got.whole) wholeFiles.push(f); else others++;
      return false;
    });
  }
  const offenders = held.filter((f) => !pathAllowed(f, check.files, { allowTests: check.allowTests }));
  if (check.scope === "function") {
    if (!facts.irFiles) return { verdict: "unverifiable", reason: "where each import is written is not known to this check. NOT treated as satisfied.", offenders: [] };
    for (const f of held) if (!offenders.includes(f) && importsAtModuleLevel(facts.irFiles[f], tool)) offenders.push(f);
  }
  if (offenders.length) {
    // the offender keys stay files (a hook compares them across edits); the reason says the line
    const at = (f: string) => { const l = facts.importLineOf?.(f, tool); return l ? `${f}:${l}` : f; };
    return violated(`${what} ${check.symbols ? "are" : "is"} imported ${side ? `in code that runs in the ${side} ` : ""}${check.scope === "function" ? "at module level or " : ""}outside ${describeAllowList(check.files, check.allowTests)}: ${offenders.map(at).join(", ")}.`, offenders,
      "import statements the parser read");
  }
  const outsideWhole = wholeFiles.filter((f) => !pathAllowed(f, check.files, { allowTests: check.allowTests }));
  if (unplaced.length || outsideWhole.length) {
    return {
      verdict: "unverifiable",
      reason: [
        ...(unplaced.length ? [`${spelled} is imported where nothing says the code runs: ${unplaced.slice(0, 6).join(", ")}${unplaced.length > 6 ? ", …" : ""}`] : []),
        ...(outsideWhole.length ? [`${outsideWhole.slice(0, 6).join(", ")}${outsideWhole.length > 6 ? ", …" : ""} bind${outsideWhole.length === 1 ? "s" : ""} the whole of ${spelled} (a namespace, a default, a require), so ${outsideWhole.length === 1 ? "it" : "they"} may use ${check.symbols!.join(", ")}`] : []),
      ].join("; ") + ". NOT treated as satisfied.",
      offenders: [],
    };
  }
  const elsewhere = check.symbols && others ? `; ${others} other file(s) import other names from it, which the rule does not cover` : "";
  if (side) {
    return passed(held.length ? `${what} ${check.symbols ? "are" : "is"} imported in ${side} code only in ${held.join(", ")}${elsewhere}` : `no file that runs in the ${side} imports ${what} (it is imported in ${importers.join(", ")})${elsewhere}`,
      [...NOT_FOLLOWED, `where a file runs is read from runs_in.ts, not from a run`]);
  }
  return passed(held.length ? `${what} ${check.symbols ? "are" : "is"} imported only in ${held.join(", ")}${elsewhere}` : `no file imports ${what}${elsewhere}`, NOT_FOLLOWED);
}

/** "did you mean `tools.collect`? 3 files import it" — the imported names
 *  that end with, or contain, what was asked for. */
function suggestImport(facts: CheckFacts, asked: string): string {
  const counts = new Map<string, number>();
  for (const tools of Object.values(facts.importsByFile)) for (const t of new Set(tools)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const near = [...counts].filter(([t]) => t !== asked && (t.endsWith(`.${asked}`) || t.endsWith(`/${asked}`) || t.includes(asked)))
    .sort((a, b) => b[1] - a[1]).slice(0, 3);
  return near.length ? ` Did you mean ${near.map(([t, n]) => `\`${t}\` (${n} file${n === 1 ? "" : "s"} import it)`).join(" or ")}?` : "";
}

export function describeImportOnly(check: ImportOnlyCheck): string {
  const what = check.symbols ? `${check.symbols.map((s) => `\`${s}\``).join(", ")} from \`${check.tool}\`` : `\`${check.tool}\``;
  return `${what} imported ${check.runsIn ? `in ${check.runsIn} code ` : ""}only ${check.scope === "function" ? "inside functions, " : ""}in ${describeAllowList(check.files, check.allowTests)}`;
}
