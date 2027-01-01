// `vibegraph-knowledge affected` (2026-09-28) — which discovered tests to run
// for a set of changed files, and which threads the change touches. The same
// intersection the contracts' "Tested by" line uses (src/shared/test_reach.ts),
// read the other way: from the files that changed to the tests that reach them.
//
// Zero tokens, nothing run. A changed file no discovered test reaches is named
// as such, never read as safe — discovery may not see every test runner.

import { relative, resolve, isAbsolute } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { affectedTests } from "../../src/shared/test_reach.ts";
import { commandLine, testCommands } from "../../src/server/test_commands.ts";
import { workingTreeDelta } from "./check.mjs";
import { cliPath } from "./winpath.mjs";

export const AFFECTED_USAGE = `affected [<root>] [<file>...] [options]   which discovered tests reach the changed files, and which threads they touch
      --uncommitted        the working tree's changes against HEAD are the changed files
      --json               the raw result instead of the report: each test carries \`run\`
                           ({argv, cwd, from}, or null with \`runReason\`), and \`commands\`
                           lists each distinct command once, with the tests it runs
      exit 0 always (a report, not a gate) · 2 bad arguments or no files named`;

export function runAffected({ root, files = [], uncommitted = false, envelope, pipeline, cache = false, loaded = null }) {
  const absRoot = resolve(cliPath(root));
  let changed = files.map((f) => {
    const abs = isAbsolute(f) ? f : resolve(process.cwd(), f);
    return relative(absRoot, abs).split("\\").join("/");
  });
  const notes = [];
  if (uncommitted) {
    try {
      const d = workingTreeDelta(absRoot);
      changed.push(...d.entries.map((e) => e.file));
      if (d.outside) notes.push(`--uncommitted: ${d.outside} changed file${d.outside === 1 ? "" : "s"} outside this project's folder of the repository ${d.outside === 1 ? "is" : "are"} not this project's, and ${d.outside === 1 ? "is" : "are"} left out`);
    } catch { notes.push("--uncommitted: this is not a git repository, so there are no uncommitted changes to read"); }
  }
  changed = [...new Set(changed)].sort();
  const { envelope: env } = loaded ?? loadEnvelope(absRoot, envelope, pipeline ?? {}, { cache });
  const parsed = new Set(Object.keys(env.files));
  const reached = affectedTests(env.threads, env.entryPoints, changed, env.files);
  // How to run each one, from the project's own files (test_commands.ts);
  // derived, never run.
  const { runs, commands } = testCommands(absRoot, reached, env.entryPoints, env.files);
  const tests = reached.map((t) => ({ ...t, ...runs.get(t.entryPointId) }));
  const testIds = new Set(env.entryPoints.filter((e) => e.kind === "test").map((e) => e.id));
  const threads = env.threads
    .filter((t) => t.entryPointId && !testIds.has(t.entryPointId))
    .map((t) => ({ entryPointId: t.entryPointId, via: changed.filter((f) => (t.filesReached ?? []).includes(f) || t.nodes.some((n) => n.file === f)) }))
    .filter((t) => t.via.length)
    .sort((a, b) => a.entryPointId.localeCompare(b.entryPointId));
  const reachedByTest = new Set(tests.flatMap((t) => t.via));
  const untested = changed.filter((f) => parsed.has(f) && !reachedByTest.has(f));
  const notParsed = changed.filter((f) => !parsed.has(f));
  return { changed, tests, threads, untested, notParsed, notes, commands };
}

export function formatAffected(r) {
  const lines = [];
  if (!r.changed.length) return "No changed files.\n";
  lines.push(`${r.changed.length} changed file(s).`, "");
  lines.push(r.tests.length ? `Tests to run (${r.tests.length}):` : "No discovered test reaches these files.");
  // tests whose file only LOADS the change: one line per test file, since every test in it says the same
  const byLoad = new Map();
  for (const t of r.tests) if (t.loads?.length === t.via.length) (byLoad.get(t.file) ?? byLoad.set(t.file, []).get(t.file)).push(t);
  for (const t of r.tests) {
    if (t.loads?.length === t.via.length) continue;
    lines.push(`  ${t.entryPointId}   reaches ${t.via.join(", ")}`);
    if (t.run) lines.push(`      run: ${commandLine(t.run)}`);
    else if (t.runReason) lines.push(`      no command: ${t.runReason}`);
  }
  if (byLoad.size) lines.push("", `Of these, in ${byLoad.size} test file(s) no call into the change was linked; the file loads it, itself or through other files:`);
  for (const [file, ts] of byLoad) {
    lines.push(`  ${file}   ${ts.length} test${ts.length === 1 ? "" : "s"}, loads ${[...new Set(ts.flatMap((t) => t.via))].sort().join(", ")}`);
    if (!ts[0].run && ts[0].runReason) lines.push(`      no command: ${ts[0].runReason}`);
  }
  if (r.commands?.length) {
    lines.push("", `Commands to run them (${r.commands.length}, each once):`);
    for (const c of r.commands) lines.push(`  ${commandLine(c)}   (${c.tests.length} test${c.tests.length === 1 ? "" : "s"}; ${c.from})`);
  }
  lines.push("", r.threads.length ? `Threads the change touches (${r.threads.length}):` : "No thread reaches these files.");
  for (const t of r.threads) lines.push(`  ${t.entryPointId}   via ${t.via.join(", ")}`);
  if (r.untested.length) lines.push("", `Changed, and no discovered test reaches it: ${r.untested.join(", ")}`);
  if (r.notParsed.length) lines.push("", `Not parsed (no IR, so nothing is known about them): ${r.notParsed.join(", ")}`);
  for (const n of r.notes) lines.push("", n);
  return lines.join("\n") + "\n";
}
