// Cost of the two new methods, kept apart from the deterministic report: time
// per build in one warm process, and peak memory in a fresh process each time.
// The small cases say little about cost, so one larger real project is measured
// too: a copy of this repository's own src/ folder, which nobody has labelled.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { buildCandidates } from "../../src/server/arch_candidates.ts";
import { leidenPartition } from "./leiden.mjs";
import { factsFor } from "./methods1b.mjs";
import { REPO, derive, parseProject, withCopy } from "./pipeline.mjs";
import { environment, stats } from "./timing.mjs";

export const LARGER = { id: "vibegraph-src", root: "src" };
export const SMALL_REPS = 40;
export const LARGE_REPS = 30;
export const MEMORY_REPS = 7;
const WARM_UP = 5;
const STAGES = {
  simple: (facts) => buildCandidates(facts),
  leiden: (facts) => buildCandidates(facts, { partition: leidenPartition() }),
};

export const DEFINITIONS_1B = {
  parse: "walk, parse, link, discover and extract threads, once. Not part of either method",
  facts: "import graph, table and file zones, generated headers and unread files, once. The same for both methods; the stack index and the crossings are not in it",
  build: `evidence, blocks, partition and view from facts already gathered, in one process. The first ${WARM_UP} runs of each method are discarded, and the two methods take turns`,
  peak: "the most memory a fresh Node process held (resident set, from getrusage) while it read the project's facts from a file and built the view once. \"none\" reads the facts and builds nothing, so it is the floor",
  p95: "nearest rank",
};

function builds(facts, reps) {
  const out = { simple: [], leiden: [] };
  for (let i = 0; i < WARM_UP + reps; i++) {
    for (const [id, build] of Object.entries(STAGES)) {
      const t0 = performance.now();
      build(facts);
      if (i >= WARM_UP) out[id].push(performance.now() - t0);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([id, xs]) => [id, stats(xs)]));
}

function peaks(facts) {
  const dir = mkdtempSync(join(tmpdir(), "vg-arch-peak-"));
  try {
    const file = join(dir, "facts.json");
    writeFileSync(file, JSON.stringify(facts));
    const out = { none: [], simple: [], leiden: [] };
    for (let i = 0; i < MEMORY_REPS; i++) for (const m of Object.keys(out)) {
      const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(REPO, "bench/arch/peak1b.mjs"), file, m], { encoding: "utf-8", cwd: REPO });
      if (r.status !== 0) throw new Error(`a memory trial failed: ${r.stderr.trim()}`);
      out[m].push(JSON.parse(r.stdout).peakKb / 1024);
    }
    return { factsMb: Number((statSync(file).size / 1048576).toFixed(1)), unit: "MB", ...Object.fromEntries(Object.entries(out).map(([m, xs]) => [m, stats(xs)])) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function measureOne({ id, root: caseRoot }, reps, memory) {
  return withCopy(caseRoot, (root) => {
    const t0 = performance.now();
    const parsed = parseProject(root);
    const t1 = performance.now();
    const derived = derive(parsed.envelope, root);
    const t2 = performance.now();
    const facts = factsFor(parsed, derived, root);
    const t3 = performance.now();
    const { view } = STAGES.simple(facts);
    const { files, entryPoints, symbols, components } = view.system;
    return {
      id, root: caseRoot, size: { files, entryPoints, symbols, edges: view.edges.length, components },
      parseMs: Math.round(t1 - t0), factsMs: Math.round(t3 - t2), build: builds(facts, reps),
      ...(memory ? { peak: peaks(facts) } : {}),
    };
  });
}

export function measure1b(cases, note = () => {}) {
  const env = environment();
  const small = cases.map((c) => { note(`timing ${c.id}`); return measureOne(c, SMALL_REPS, false); });
  note(`timing ${LARGER.id}, with peak memory`);
  return { format: "vibegraph.arch-bench-timing", version: 1, milestone: "1B", unit: "ms", ...env, definitions: DEFINITIONS_1B, cases: small, larger: measureOne(LARGER, LARGE_REPS, true) };
}

/** What the choice rule reads. */
export const costOf = (timing) => (timing?.larger?.peak ? Object.fromEntries(["simple", "leiden"].map((m) => [m, { medianMs: timing.larger.build[m].p50, peakMb: timing.larger.peak[m].p50 }])) : null);

export function timingLines1b(t) {
  const s = (x, u = "ms") => `median ${x.p50}, p95 ${x.p95} ${u} (n ${x.n})`;
  return [...t.cases, t.larger].flatMap((c) => [
    `${c.id}: ${c.size.files} files, ${c.size.symbols} symbols, ${c.size.edges} edges; parse ${c.parseMs} ms, facts ${c.factsMs} ms`,
    ...["simple", "leiden"].map((m) => `  ${m}: ${s(c.build[m])}${c.peak ? `; peak ${s(c.peak[m], "MB")}` : ""}`),
    ...(c.peak ? [`  floor: peak ${s(c.peak.none, "MB")}`] : []),
  ]);
}
