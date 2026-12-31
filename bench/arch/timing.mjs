// Build time, kept apart from the deterministic report: these numbers belong to
// one machine on one day. Trials run one after another, so none disturbs another.

import { spawnSync } from "node:child_process";
import { cpus, platform, release } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { REPO, derive, parseProject, withCopy } from "./pipeline.mjs";

export const COLD_REPS = 8;
export const WARM_REPS = 40;
const WARM_UP = 5;

export const DEFINITIONS = {
  cold: "one fresh Node process per trial, from its start to its exit: load the pipeline, parse the project with no VibeGraph cache, build the model and regroup it. The operating system's file cache is whatever earlier trials left.",
  coldParse: "the parse inside a cold trial: walk, parse, link, discover and extract threads",
  coldModel: "the rest inside a cold trial: stack, crossings, model, regroup and hierarchy, first run in the process",
  warm: `the same rest, repeated in one process on an envelope already parsed. The first ${WARM_UP} runs are discarded.`,
  p95: `nearest rank. With ${COLD_REPS} samples it is the largest one, so read a cold p95 as the worst seen.`,
  spread: "max minus min",
};

const round = (x) => Number(x.toFixed(2));

/** Nearest-rank percentiles, in milliseconds. */
export function stats(samples) {
  const s = [...samples].sort((a, b) => a - b);
  const rank = (p) => s[Math.max(0, Math.ceil(p * s.length) - 1)];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const stdev = s.length > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (s.length - 1)) : 0;
  return { n: s.length, p50: round(rank(0.5)), p95: round(rank(0.95)), min: round(s[0]), max: round(s[s.length - 1]), spread: round(s[s.length - 1] - s[0]), stdev: round(stdev) };
}

function coldTrial(root) {
  const t0 = performance.now();
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(REPO, "bench/arch/cold.mjs"), root], { encoding: "utf-8", cwd: REPO });
  const total = performance.now() - t0;
  if (r.status !== 0) throw new Error(`a cold trial failed: ${r.stderr.trim()}`);
  return { total, ...JSON.parse(r.stdout) };
}

function warmTrials(root) {
  const { envelope } = parseProject(root);
  const out = [];
  for (let i = 0; i < WARM_UP + WARM_REPS; i++) {
    const t0 = performance.now();
    derive(envelope, root);
    if (i >= WARM_UP) out.push(performance.now() - t0);
  }
  return out;
}

/** Every case, cold trials taken in turn round the cases so slow drift in the
 *  machine falls on all of them. */
export function measure(cases, note = () => {}) {
  const inCopies = (left, copies) => (left.length ? withCopy(left[0].root, (root) => inCopies(left.slice(1), [...copies, { id: left[0].id, root }])) : run(copies));
  const run = (copies) => {
    const cold = new Map(copies.map((c) => [c.id, []]));
    for (let i = 0; i < COLD_REPS; i++) {
      note(`cold trials, round ${i + 1} of ${COLD_REPS}`);
      for (const c of copies) cold.get(c.id).push(coldTrial(c.root));
    }
    note("warm trials");
    return copies.map((c) => ({
      id: c.id,
      cold: stats(cold.get(c.id).map((x) => x.total)),
      coldParse: stats(cold.get(c.id).map((x) => x.parse)),
      coldModel: stats(cold.get(c.id).map((x) => x.model)),
      warm: stats(warmTrials(c.root)),
    }));
  };
  return inCopies(cases, []);
}

const out = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf-8", cwd: REPO }); return r.status === 0 ? (r.stdout || r.stderr).trim() : null; };

/** Where the numbers came from. No host or user name. */
export function environment() {
  const cpu = cpus();
  const status = out("git", ["status", "--porcelain"]);
  return {
    revision: out("git", ["rev-parse", "HEAD"]),
    dirty: status === null ? null : status.length > 0,
    trees: Object.fromEntries(["src", "scripts", "bench/arch"].map((d) => [d, out("git", ["rev-parse", `HEAD:${d}`])])),
    node: process.version, python: out("python3", ["--version"]),
    os: `${platform()} ${release()}`, cpu: cpu[0]?.model?.trim() ?? null, cores: cpu.length,
  };
}

export function timingLines(t) {
  const ms = (s) => `${s.p50} / ${s.p95} ms (n ${s.n}, ${s.min} to ${s.max})`;
  return [
    "build time, p50 / p95 (samples, min to max):",
    ...t.cases.flatMap((c) => [`  ${c.id}`, `    cold ${ms(c.cold)}`, `    warm ${ms(c.warm)}`]),
  ];
}
