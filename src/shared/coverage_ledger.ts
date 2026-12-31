// THE COVERAGE LEDGER (2026-10-22, the root-cause handoff RC2: "the analysis
// does not say what it did not read"). Every file the walk saw, accounted
// for: read (and, for a `.js` or a page, why), read and failed, deferred with
// why, code no frontend reads, a skipped folder, or plain documents, data and
// assets. Built by src/server/source_walk.ts; shown in the export README, the
// architecture page, `vibegraph-knowledge coverage` and the setup panel, so an
// unread share is said wherever the analysis is. Webview-safe.

export interface LedgerFile { file: string; lines: number; reason: string }
export interface LedgerGroup { kind: string; files: number; lines: number; examples: string[] }

export interface CoverageLedger {
  /** read by a frontend, failures excluded */
  parsed: { files: number; lines: number; byLanguage: Record<string, { files: number; lines: number }> };
  /** `.js`/`.jsx` read because evidence named them (counted in parsed) */
  admitted: LedgerFile[];
  /** pages read as their inline scripts (counted in parsed, by script lines) */
  pages: LedgerFile[];
  /** walked, and the parser produced nothing (not counted in parsed) */
  failed: LedgerFile[];
  /** `.js`/`.jsx`/pages not read, with why */
  deferred: LedgerFile[];
  /** code no frontend reads, grouped by kind */
  notRead: LedgerGroup[];
  /** folders not walked → the files they held */
  skippedDirs: Record<string, number>;
  /** 2026-11-03: folders whose count ran out of budget, so their number in
   *  `skippedDirs` is a FLOOR, not what they hold (src/server/source_walk.ts) */
  skippedDirsCapped?: string[];
  /** files of no kind known as code: documents, data and assets, and a language nobody has added a row for */
  other: number;
  /** 2026-12-27: `other` by extension, so a language missing from UNREAD_CODE_KINDS can be seen */
  otherKinds?: Record<string, number>;
  /** 2026-12-29: how each call was answered, for a language whose linker says why it linked none (GDScript) */
  calls?: Record<string, CallCount>;
  /** 2026-10-23: test runners whose globs reach files the walk did not read (src/server/test_runners.ts) */
  testRunners?: RunnerReach[];
}

/** Calls into the project, into the engine, and the gaps by reason. */
export interface CallCount { linked: number; engine: number; gaps: Record<string, number>; connects?: { all: number; named: number } }

const GAP_WORDS: Record<string, string> = {
  "receiver-untyped": "on a value with no written type",
  "receiver-wider": "on a value whose written type lacks the function, which another script defines",
  "receiver-expression": "on the result of another call or an index, of no written type",
  overridden: "to a function a deeper script overrides",
  "computed-path": "on a script loaded by a computed path",
  "not-found": "to a name no file here defines",
  ambiguous: "to a name more than one file defines",
};

/** Count them from the linked IR. A language that stamps no reason is not counted. */
export function countCalls(irs: Iterable<{ language?: string; nodes?: ReadonlyArray<Record<string, unknown>>; edges?: ReadonlyArray<Record<string, unknown>> } | undefined>): Record<string, CallCount> {
  const out: Record<string, CallCount> = {};
  for (const ir of irs) {
    if (ir?.language !== "gdscript") continue;
    const c = (out[ir.language] ??= { linked: 0, engine: 0, gaps: {} });
    const called = new Set((ir.edges ?? []).filter((e) => e.type === "reference").map((e) => e.source));
    for (const x of ir.nodes ?? []) {
      if (x.byEngine || x.onSignal) { if (x.onSignal && c.connects) c.connects.named++; continue; }
      if (/(^|\.)connect$/.test(String(x.funcName ?? x.callTarget ?? "")) && x.unlinked === "engine") (c.connects ??= { all: 0, named: 0 }).all++;
      const why = x.unlinked as string | undefined;
      if (why === "engine") c.engine++;
      else if (why) c.gaps[why] = (c.gaps[why] ?? 0) + 1;
      else if (called.has(x.id)) c.linked++;
    }
  }
  return out;
}

function callLines(calls: Record<string, CallCount> | undefined): string[] {
  const out: string[] = [];
  for (const [lang, c] of Object.entries(calls ?? {})) {
    const gaps = Object.entries(c.gaps).sort((a, b) => b[1] - a[1]);
    const open = gaps.reduce((s, [, k]) => s + k, 0), all = c.linked + c.engine + open;
    if (!all) continue;
    const pct = (k: number) => `${((100 * k) / all).toFixed(0)} %`;
    out.push("", `**Calls in ${lang}** (${n(all)}): ${n(c.linked)} linked to a function of this project (${pct(c.linked)}), ${n(c.engine)} into the engine (${pct(c.engine)}), ${n(open)} not answered (${pct(open)}).`);
    if (open) out.push("A call not answered is a gap. It is never guessed, so a function with no caller here may still have one:");
    for (const [why, k] of gaps) out.push(`- ${n(k)} ${GAP_WORDS[why] ?? why}`);
    if (c.connects) out.push(`Signals: ${n(c.connects.all)} connect() calls, ${n(c.connects.named)} linked to the function they are handed. The others are handed an inline function, which is read where it is written, or a value that names none. An emit() is not joined to the functions connected to it.`);
  }
  return out;
}

export interface RunnerReach {
  runner: "vitest" | "jest";
  /** the package folder ("" = the project root) */
  package: string;
  /** where the globs came from: the config file, or null for the runner's defaults */
  config: string | null;
  /** files the runner would run that the walk did not read, by folder */
  outside: Array<{ dir: string; files: number; examples: string[]; why: string }>;
  /** the config computes its lists: nothing was compared */
  computed?: string;
}

/** The ledger's lines for the runners. */
export function runnerReachLines(rs: readonly RunnerReach[] | undefined): string[] {
  if (!rs?.length) return [];
  const out = ["", "**Test runners reach files VibeGraph does not read** (they run as tests; a contract's Tested by does not count them):"];
  for (const r of rs) {
    const who = `${r.runner}${r.package ? ` in \`${r.package}/\`` : ""} (${r.config ? `globs from \`${r.config}\`` : "its default globs"})`;
    if (r.computed) { out.push(`- ${who}: ${r.computed}, so whether it reaches the skipped folders was not decided`); continue; }
    for (const o of r.outside) out.push(`- ${who} runs ${plural(o.files, "file")} under \`${o.dir}/\`, ${o.why} (${o.examples.map((e) => `\`${e}\``).join(", ")}${o.files > o.examples.length ? ", …" : ""})`);
  }
  return out;
}

/** File kinds that carry behaviour no frontend reads, by extension or name.
 *  Data: GitHub Linguist's programming, markup-with-code and config-that-runs
 *  kinds a repository commonly holds. Add a row when one is met. */
export const UNREAD_CODE_KINDS: ReadonlyArray<{ kind: string; ext?: string[]; name?: RegExp; path?: RegExp }> = [
  { kind: "Vue / Svelte / Astro components", ext: [".vue", ".svelte", ".astro"] },
  { kind: "notebooks", ext: [".ipynb"] },
  { kind: "shaders", ext: [".gdshader", ".gdshaderinc", ".glsl", ".vert", ".frag", ".comp", ".hlsl", ".wgsl", ".metal", ".shader"] },
  { kind: "Go", ext: [".go"] },
  { kind: "Java / Kotlin / Scala", ext: [".java", ".kt", ".kts", ".scala", ".groovy"] },
  { kind: "Ruby", ext: [".rb"] },
  { kind: "PHP", ext: [".php"] },
  { kind: "C#", ext: [".cs"] },
  { kind: "Swift / Objective-C", ext: [".swift", ".m", ".mm"] },
  { kind: "C", ext: [".c"] },
  { kind: "Lua / Perl / R", ext: [".lua", ".pl", ".pm", ".r"] },
  { kind: "Elixir / Erlang / Dart", ext: [".ex", ".exs", ".erl", ".dart"] },
  { kind: "Haskell / OCaml / F# / Clojure", ext: [".hs", ".ml", ".mli", ".fs", ".fsx", ".clj", ".cljs", ".cljc"] },
  { kind: "Zig / Nim / Julia / Solidity", ext: [".zig", ".nim", ".jl", ".sol"] },
  { kind: "PowerShell / batch / zsh / fish", ext: [".ps1", ".bat", ".cmd", ".zsh", ".fish"] },
  { kind: "Terraform", ext: [".tf", ".hcl"] },
  { kind: "Dockerfiles", name: /^Dockerfile(\..+)?$|\.dockerfile$/i },
  { kind: "Makefiles", name: /^(GNUmakefile|Makefile|makefile)$/ },
  { kind: "CI workflows", path: /^\.github\/workflows\/[^/]+\.ya?ml$/ },
];

/** A path's extension in lower case, or "" (a dotfile such as `.gitignore` has none). */
export function extensionOf(rel: string): string {
  const base = rel.split("/").pop() ?? rel;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

/** The unread-code kind of a path, or null when it is not known as code. */
export function unreadKindOf(rel: string): string | null {
  const base = rel.split("/").pop() ?? rel;
  const ext = extensionOf(rel);
  return UNREAD_CODE_KINDS.find((k) => (k.ext && ext && k.ext.includes(ext)) || k.name?.test(base) || k.path?.test(rel))?.kind ?? null;
}

const n = (x: number) => x.toLocaleString("en-GB");
const plural = (k: number, one: string, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;

/** What was not analysed, as a count: deferred, failed and unread code (skipped folders apart). */
export function ledgerUnread(l: CoverageLedger): { files: number; lines: number } {
  const groups = [...l.deferred, ...l.failed];
  return {
    files: groups.length + l.notRead.reduce((s, g) => s + g.files, 0),
    lines: groups.reduce((s, f) => s + f.lines, 0) + l.notRead.reduce((s, g) => s + g.lines, 0),
  };
}

/** One line: "not analysed: 2 files, 6,100 lines", or null when everything code-like was read. */
export function ledgerHeadline(l: CoverageLedger): string | null {
  const u = ledgerUnread(l);
  return u.files ? `not analysed: ${plural(u.files, "file")}, ${plural(u.lines, "line")}` : null;
}

/** The ledger as Markdown lines (the export README, architecture.md, the CLI). */
export function ledgerInWords(l: CoverageLedger, max = 12): string[] {
  const out: string[] = [];
  const langs = Object.entries(l.parsed.byLanguage).map(([k, v]) => `${k} ${plural(v.files, "file")} (${plural(v.lines, "line")})`).join(", ");
  out.push(`Read: ${plural(l.parsed.files, "file")}, ${plural(l.parsed.lines, "line")}${langs ? ` (${langs})` : ""}.`);
  const head = ledgerHeadline(l);
  out.push(head ? `${head[0].toUpperCase()}${head.slice(1)}, listed below. Nothing VibeGraph shows describes them.` : "Every file of a kind VibeGraph knows as code was read.");
  out.push(...callLines(l.calls));
  const list = (title: string, xs: LedgerFile[]) => {
    if (!xs.length) return;
    out.push("", `**${title}** (${xs.length}):`);
    for (const f of xs.slice(0, max)) out.push(`- \`${f.file}\` (${plural(f.lines, "line")}): ${f.reason}`);
    if (xs.length > max) out.push(`- and ${xs.length - max} more`);
  };
  list("Read because the evidence names them", l.admitted);
  list("Pages read as their inline scripts", l.pages);
  list("Read, and the parser produced nothing", l.failed);
  list("Not read", l.deferred);
  if (l.notRead.length) {
    out.push("", `**Code no frontend reads:**`);
    for (const g of l.notRead) out.push(`- ${g.kind}: ${plural(g.files, "file")}, ${plural(g.lines, "line")} (${g.examples.map((e) => `\`${e}\``).join(", ")}${g.files > g.examples.length ? ", …" : ""})`);
  }
  const dirs = Object.entries(l.skippedDirs);
  const capped = new Set(l.skippedDirsCapped ?? []);
  if (dirs.length) out.push("", `**Folders not walked:** ${dirs.map(([d, k]) => `\`${d}/\` (${skippedCount(k, capped.has(d))})`).join(", ")}.`);
  out.push(...runnerReachLines(l.testRunners));
  out.push("", `Not known as code: ${plural(l.other, "file")}${otherInWords(l.otherKinds)}. Documents, data and assets belong here. A programming language here is one VibeGraph does not know, so it was not read either.`);
  return out;
}

/** The kinds of `other`, most files first: " (`.png` 210, `.md` 40, and 3 more kinds)". */
function otherInWords(kinds: Record<string, number> | undefined, max = 12): string {
  const xs = Object.entries(kinds ?? {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  if (!xs.length) return "";
  const shown = xs.slice(0, max).map(([k, v]) => `${k.startsWith(".") ? `\`${k}\`` : k} ${n(v)}`);
  return ` (${shown.join(", ")}${xs.length > max ? `, and ${plural(xs.length - max, "more kind")}` : ""})`;
}

/** How much a folder not walked held: exact, or a floor when counting it ran
 *  out of budget (a data lake, a model-checkpoint folder, a mounted volume). */
export function skippedCount(files: number, capped: boolean): string {
  if (!capped) return plural(files, "file");
  return files ? `at least ${plural(files, "file")}, counting stopped` : "not counted";
}

/** The ledger as a page (the export's coverage.md, `vibegraph-knowledge coverage`). */
export function ledgerPage(l: CoverageLedger, project: string): string {
  return [
    `# What VibeGraph read in ${project}`,
    "",
    "Every file the walk saw, accounted for. A `.js` file is read only when something says it is source, and a page only for its inline scripts; anything not read is listed with why. Before saying code is unused, untested or absent, check that it was read.",
    "",
    ...ledgerInWords(l, 50),
    "",
  ].join("\n");
}

/** One line for the top of another page, or null when nothing code-like was left unread. */
export function ledgerNote(l: CoverageLedger | null | undefined): string | null {
  const head = l ? ledgerHeadline(l) : null;
  return head ? `> **${head[0].toUpperCase()}${head.slice(1)}** (\`coverage.md\` lists them, each with why). Nothing on this page describes them.` : null;
}
