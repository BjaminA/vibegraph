// THE ONE SOURCE WALK (2026-10-22, the root-cause handoff RC2). The server,
// the CLI pipeline and the envelope cache each walked the project with their
// own loop, and none said what it passed over except whole folders. This walk
// is shared: it returns the files to parse (registered by extension, or
// admitted by evidence, source_admission.ts) and the coverage ledger
// (src/shared/coverage_ledger.ts) of everything else it saw.
//
// Skips as before: dot folders, npm's folder, compiled output (recorded with
// its file count) and what `.vibegraphignore` names (recorded too). Recording
// how much a skipped folder held is BUDGETED: no tree is walked to the end for
// a number (countFiles below).

import * as fs from "fs";
import * as path from "path";
import { COMPILED_OUTPUT_DIRS, admissionFor, languageForFile, shouldSkipDir } from "./languages.ts";
import { projectIgnore, type ProjectIgnore } from "./project_ignore.ts";
import { admitSources } from "./source_admission.ts";
import { countCalls, extensionOf, unreadKindOf, type CoverageLedger, type LedgerGroup } from "../shared/coverage_ledger.ts";
import { inlineScripts } from "../../scripts/frontends/inline_scripts.mjs";
import { embeddedHostOf, embeddedScripts } from "../../scripts/frontends/embedded_shell.mjs";
import { runnerReach } from "./test_runners.ts";

export interface WalkedSource { rel: string; full: string; langId: string; admittedBy?: string; lines?: number }
export interface SourceWalk { sources: WalkedSource[]; skippedDirs: Record<string, number>; ledger: CoverageLedger }

const MAX_COUNT_BYTES = 8 * 1024 * 1024;

/** Lines in a file (a final line with no break counts); 0 when unreadable or huge. */
export function countLines(full: string): number {
  try {
    if (fs.statSync(full).size > MAX_COUNT_BYTES) return 0;
    const buf = fs.readFileSync(full);
    if (!buf.length) return 0;
    let k = 0;
    for (let i = 0; i < buf.length; i++) if (buf[i] === 10) k++;
    return buf[buf.length - 1] === 10 ? k : k + 1;
  } catch { return 0; }
}

// 2026-11-03 (a field review on a Python research platform: `vibegraph setup`
// never finished. It sat in uninterruptible disk wait deep inside a
// partitioned data folder (`symbol=…/date=…`) that `.gitignore` had already
// excluded, walked in full only so the ledger could say how many files it
// held. That tree holds millions of partition files, and the hooks
// would have walked it again on every edit.) A skipped tree is worth a NUMBER,
// never a WAIT. So counting is budgeted: a cap per folder, one deadline for the
// whole walk, directories read as a stream so a single enormous folder stops
// early too, and a count that ran out reported as a floor, never as the truth.
export const COUNT_FILES_PER_DIR = 20_000;
export const COUNT_DEADLINE_MS = 2_000;

/** A walk's counting budget: files per folder, and one deadline for them all. */
export interface CountBudget { perDir: number; until: number }

/** Files under `dir`: exact, or a floor when the budget ran out (`capped`). */
function countFiles(dir: string, budget: CountBudget): { files: number; capped: boolean } {
  let files = 0;
  let capped = false;
  const go = (d: string): void => {
    let handle: fs.Dir;
    try { handle = fs.opendirSync(d); } catch { return; }
    try {
      for (;;) {
        if (files >= budget.perDir || Date.now() > budget.until) { capped = true; return; }
        const e = handle.readSync();
        if (!e) return;
        if (e.isDirectory()) { go(path.join(d, e.name)); if (capped) return; }
        else if (e.isFile()) files += 1;
      }
    } finally { handle.closeSync(); }
  };
  go(dir);
  return { files, capped };
}

/** Every file the project holds that the walk visits, with what it is. */
export function walkSources(root: string, opts: { ig?: ProjectIgnore; count?: { perDir?: number; deadlineMs?: number } } = {}): SourceWalk {
  const ig = opts.ig ?? projectIgnore(root);
  const skippedDirs: Record<string, number> = {};
  const cappedDirs: string[] = [];
  const budget: CountBudget = { perDir: opts.count?.perDir ?? COUNT_FILES_PER_DIR, until: Date.now() + (opts.count?.deadlineMs ?? COUNT_DEADLINE_MS) };
  const count = (rel: string, full: string): void => {
    const { files, capped } = countFiles(full, budget);
    skippedDirs[rel] = files;
    if (capped) cappedDirs.push(rel);
  };
  const own: WalkedSource[] = [];
  const candidates: string[] = [];
  const rest: string[] = [];
  const hosted: string[] = []; // shell inside another file (embedded_shell.mjs)
  const fullOf = new Map<string, string>();
  const visit = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (entry.isDirectory()) {
        if (ig.skipDir(rel)) { count(rel, full); continue; }
        if (!shouldSkipDir(entry.name)) { visit(full); continue; }
        if (COMPILED_OUTPUT_DIRS.includes(entry.name)) count(rel, full);
        continue;
      }
      if (!entry.isFile() || ig.skipFile(rel)) continue;
      fullOf.set(rel, full);
      const lang = languageForFile(entry.name, full);
      if (lang) own.push({ rel, full, langId: lang.id });
      else if (embeddedHostOf(rel)) hosted.push(rel);
      else if (admissionFor(entry.name) && !entry.name.toLowerCase().endsWith(".d.ts")) candidates.push(rel);
      else rest.push(rel);
    }
  };
  visit(root);

  // the host files stay in what admission reads: a Procfile naming a .js is evidence it is source
  const all = [...own.map((s) => s.rel), ...candidates, ...rest, ...hosted];
  const decided = admitSources(root, candidates, own.map((s) => s.rel), all, (rel) => fullOf.get(rel) ?? path.join(root, rel));
  const sources = [...own];
  for (const rel of candidates) {
    const why = decided.admitted.get(rel);
    if (why) sources.push({ rel, full: fullOf.get(rel)!, langId: admissionFor(rel)!.lang.id, admittedBy: why });
  }
  // 2026-10-30: shell inside another file is read as bash, as part of that file
  // (embedded_shell.mjs): a workflow, a composite action, a Dockerfile, a
  // Procfile, a systemd unit. The walk skips dot folders, so a workflow and an
  // action under .github are named here; one with no script it can read is not read.
  const scriptLines = new Map<string, number>();
  const underGithub = (sub: string, depth: number): string[] => {
    if (ig.skipDir(".github") || ig.skipDir(`.github/${sub}`)) return [];
    const out: string[] = [];
    const go = (rel: string, d: number) => {
      let list: fs.Dirent[] = [];
      try { list = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        const r = `${rel}/${e.name}`;
        if (e.isDirectory()) { if (d < depth && !ig.skipDir(r)) go(r, d + 1); }
        else if (e.isFile() && embeddedHostOf(r)) out.push(r);
      }
    };
    go(`.github/${sub}`, 0);
    return out;
  };
  const SCRIPT_WORD: Record<string, string> = { "github-workflow": "run script", "github-action": "run script", dockerfile: "Docker command", procfile: "process command", systemd: "Exec line" };
  for (const rel of [...hosted, ...underGithub("workflows", 0), ...underGithub("actions", 3)]) {
    const full = fullOf.get(rel) ?? path.join(root, rel), host = embeddedHostOf(rel)!;
    if (ig.skipFile(rel)) continue;
    let ws: ReturnType<typeof embeddedScripts> | null = null;
    try { if (fs.statSync(full).size <= 256 * 1024) ws = embeddedScripts(host, fs.readFileSync(full, "utf-8")); } catch { ws = null; }
    if (!ws?.scripts.length) { if (hosted.includes(rel)) rest.push(rel); continue; }
    const n = ws.scripts.length, word = SCRIPT_WORD[host] ?? "script";
    scriptLines.set(rel, ws.scripts.reduce((k, x) => k + x.endLine - x.line + 1, 0));
    sources.push({ rel, full, langId: "bash", admittedBy: `${n} ${word}${n === 1 ? "" : "s"} (lines ${ws.scripts.map((x) => `${x.line}-${x.endLine}`).join(", ")})` });
  }
  sources.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  // the ledger
  const ledger: CoverageLedger = { parsed: { files: 0, lines: 0, byLanguage: {} }, admitted: [], pages: [], failed: [], deferred: [], notRead: [], skippedDirs, other: 0, ...(cappedDirs.length ? { skippedDirsCapped: cappedDirs.sort() } : {}) };
  for (const s of sources) {
    const page = admissionFor(s.rel)?.by === "embedded";
    const lines = scriptLines.get(s.rel) ?? (page ? inlineScripts(fs.readFileSync(s.full, "utf-8")).reduce((k, x) => k + x.endLine - x.line + 1, 0) : countLines(s.full));
    s.lines = lines;
    const by = (ledger.parsed.byLanguage[s.langId] ??= { files: 0, lines: 0 });
    by.files += 1; by.lines += lines; ledger.parsed.files += 1; ledger.parsed.lines += lines;
    if (s.admittedBy) (page ? ledger.pages : ledger.admitted).push({ file: s.rel, lines, reason: s.admittedBy });
  }
  for (const [rel, reason] of decided.deferred) ledger.deferred.push({ file: rel, lines: countLines(fullOf.get(rel)!), reason });
  const groups = new Map<string, LedgerGroup>();
  const workflows = (() => { try { return fs.readdirSync(path.join(root, ".github", "workflows")).map((f) => `.github/workflows/${f}`); } catch { return []; } })();
  for (const rel of [...rest, ...workflows.filter((w) => !scriptLines.has(w))]) {
    const kind = unreadKindOf(rel);
    if (!kind) {
      const ext = extensionOf(rel) || "(no extension)";
      ledger.other += 1; (ledger.otherKinds ??= {})[ext] = (ledger.otherKinds[ext] ?? 0) + 1;
      continue;
    }
    const g = groups.get(kind) ?? { kind, files: 0, lines: 0, examples: [] };
    g.files += 1; g.lines += countLines(fullOf.get(rel) ?? path.join(root, rel));
    if (g.examples.length < 3) g.examples.push(rel);
    groups.set(kind, g);
  }
  ledger.notRead = [...groups.values()].sort((a, b) => b.lines - a.lines);
  ledger.deferred.sort((a, b) => b.lines - a.lines);
  // a test runner whose globs reach what the walk did not read (test_runners.ts)
  const manifests = rest.filter((r) => r === "package.json" || r.endsWith("/package.json"));
  const runners = manifests.length ? runnerReach(root, manifests, skippedDirs, ledger.deferred.map((f) => f.file)) : [];
  if (runners.length) ledger.testRunners = runners;
  return { sources, skippedDirs, ledger };
}

/** Would the walk visit this path? 2026-10-23 (a field review: every
 *  ratification re-ran a full pass of minutes): the watcher asked only
 *  `.vibegraphignore` and the file's extension, so VibeGraph's own
 *  `.vibegraph/knowledge/architecture.html`, rewritten after each decision, was
 *  a "page" that changed, and so would be a `.js` under node_modules or build
 *  output. A change is the project's only where the walk would read it. */
export function walkVisits(rel: string, ig: ProjectIgnore): boolean {
  const parts = rel.split("/");
  for (let i = 0; i < parts.length - 1; i++) {
    if (shouldSkipDir(parts[i]) || ig.skipDir(parts.slice(0, i + 1).join("/"))) return false;
  }
  return !ig.skipFile(rel);
}

/** After the parse: a file with no IR moves from read to failed. */
export function settleLedger(ledger: CoverageLedger, parseErrors: Record<string, string>, sources: readonly WalkedSource[], irs?: Iterable<any>): CoverageLedger {
  const failed = Object.entries(parseErrors);
  const calls = countCalls(irs ?? []);
  if (Object.keys(calls).length) ledger = { ...ledger, calls };
  if (!failed.length) return ledger;
  const byRel = new Map(sources.map((s) => [s.rel, s]));
  const out: CoverageLedger = { ...ledger, parsed: { ...ledger.parsed, byLanguage: { ...ledger.parsed.byLanguage } }, failed: [...ledger.failed] };
  for (const [file, reason] of failed) {
    const src = byRel.get(file);
    const lang = src?.langId ?? null;
    const lines = src?.lines ?? 0;
    out.failed.push({ file, lines, reason: reason.slice(0, 200) });
    out.parsed.files -= 1; out.parsed.lines -= lines;
    if (lang && out.parsed.byLanguage[lang]) out.parsed.byLanguage[lang] = { files: out.parsed.byLanguage[lang].files - 1, lines: out.parsed.byLanguage[lang].lines - lines };
  }
  return out;
}
