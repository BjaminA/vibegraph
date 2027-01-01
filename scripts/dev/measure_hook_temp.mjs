#!/usr/bin/env node
// What one hook run costs, and what a KILLED one leaves behind.
// It measures buildEnvelopeCached, the call every hook and every
// `check` makes, from whichever checkout of the tool it is pointed at, so the
// same command gives the "before" and the "after".
//
//   node --experimental-strip-types --no-warnings scripts/dev/measure_hook_temp.mjs \
//     --label before --out bench/results/hooks/before.json
//
//   --project <dir>   the project to copy and measure (examples/fleet-telemetry)
//   --tool <dir>      the VibeGraph checkout to measure (this one)
//   --edit <file>     the file whose body is edited (a .py, .ts, .js or .mjs)
//   --repeat <n>      rounds of the five cases (5); 1 for a large project
//   --kills <n>       runs killed with SIGKILL while the extractor runs (10)
//   --cases a,b       some of: cold,same,edit,doc,source,kills
//   --work <dir>      where the private folder goes (the system temporary folder)
//   --label, --out    file the result under runs.<label> of a JSON file; the
//                     file's other keys are kept. Without --out it is printed.
//
// The project is copied, never touched. The copy, the cache and the temporary
// folder the runs see are all inside one private folder, removed at the end.
// Each case is its own Node process, as a hook is; its ms are the call alone,
// without starting Node or finding a Python. Peak memory is read from /proc
// (null away from Linux), and so are the kills.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { cpus, loadavg, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const HERE = fileURLToPath(import.meta.url);
const REPO = dirname(dirname(dirname(HERE)));
const NODE_ARGS = ["--experimental-strip-types", "--no-warnings"];
const CASES = ["cold", "same", "edit", "doc", "source"];
const STATE = { cold: "cold", same: "warm", edit: "warm", doc: "warm", source: "warm", kills: "cold" };

// ── one run, in its own process ──
if (process.argv[2] === "--one-run") {
  const [, , , tool, root] = process.argv;
  const load = (p) => import(pathToFileURL(join(tool, p)).href);
  const { pipelineHere } = await load("scripts/cli/pipeline.mjs");
  const { buildEnvelopeCached } = await load("scripts/envelope_cache.mjs");
  const pipeline = pipelineHere(root);
  const timings = {};
  const t = Date.now();
  const r = buildEnvelopeCached(root, { pipeline, timings });
  process.stdout.write(JSON.stringify({ ms: Date.now() - t, stages: timings, cache: r.cache, threads: r.envelope.threads.length }));
  process.exit(0);
}

const { values } = parseArgs({ options: {
  project: { type: "string" }, tool: { type: "string" }, edit: { type: "string" }, work: { type: "string" },
  repeat: { type: "string", default: "5" }, kills: { type: "string", default: "10" },
  cases: { type: "string", default: [...CASES, "kills"].join(",") },
  label: { type: "string", default: "run" }, out: { type: "string" },
} });
const project = resolve(values.project ?? join(REPO, "examples", "fleet-telemetry"));
const tool = resolve(values.tool ?? REPO);
const editFile = values.edit ?? (values.project ? null : "telemetry/alerts.py");
const repeat = Number(values.repeat);
const kills = Number(values.kills);
const wanted = values.cases.split(",").map((s) => s.trim());
for (const c of wanted) if (!STATE[c]) { console.error(`unknown case ${c}`); process.exit(2); }
if (wanted.includes("edit") && !editFile) { console.error("--edit <file> says which file's body to edit in another project"); process.exit(2); }

const base = mkdtempSync(join(values.work ? resolve(values.work) : tmpdir(), "vg-measure-"));
const paths = { root: join(base, "project"), cache: join(base, "cache"), tmp: join(base, "tmp") };
const env = { ...process.env, TMPDIR: paths.tmp, VG_CACHE_DIR: paths.cache };
process.on("exit", () => rmSync(base, { recursive: true, force: true }));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── the copy ──
const SKIP = new Set(["node_modules", ".git", "dist", "__pycache__", "knowledge"]);
function freshCopy() {
  rmSync(paths.root, { recursive: true, force: true });
  cpSync(project, paths.root, { recursive: true, filter: (p) => p === project || !SKIP.has(basename(p)) });
}
const freshCache = () => rmSync(paths.cache, { recursive: true, force: true });
const COMMENTS = /\.(py|sh)$/;
/** What each case does to the copy before it runs. */
const prepare = {
  cold: () => { freshCopy(); freshCache(); },
  same: () => {},
  edit: () => {
    const f = join(paths.root, editFile);
    if (!existsSync(f)) throw new Error(`--edit names no file of the project: ${editFile}`);
    appendFileSync(f, COMMENTS.test(f) ? "\n\ndef vg_measured():\n    return 1\n" : "\nfunction vgMeasured() { return 1; }\n");
  },
  doc: () => writeFileSync(join(paths.root, "vg-measured.md"), "A note.\n"),
  source: () => writeFileSync(join(paths.root, "vg_measured_new.py"), "def vg_new():\n    return 1\n"),
};

// ── processes, read from /proc ──
/** Every live process: pid, parent and command line. A zombie is not alive. */
function processes() {
  const out = [];
  let pids;
  try { pids = readdirSync("/proc").filter((p) => /^\d+$/.test(p)); } catch { return out; }
  for (const p of pids) {
    try {
      const stat = readFileSync(`/proc/${p}/stat`, "utf-8");
      const [state, ppid] = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      if (state !== "Z") out.push({ pid: Number(p), ppid: Number(ppid), cmd: readFileSync(`/proc/${p}/cmdline`, "utf-8") });
    } catch { /* gone between the two reads */ }
  }
  return out;
}
function descendants(pid) {
  const all = processes();
  const out = [];
  for (let level = [pid]; level.length;) {
    const next = all.filter((p) => level.includes(p.ppid));
    out.push(...next);
    level = next.map((p) => p.pid);
  }
  return out;
}
const peakKb = (pid) => { try { return Number(/^VmHWM:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, "utf-8"))?.[1] ?? 0); } catch { return 0; } };
const startRun = () => {
  mkdirSync(paths.tmp, { recursive: true });
  return spawn(process.execPath, [...NODE_ARGS, HERE, "--one-run", tool, paths.root], { env, stdio: ["ignore", "pipe", "pipe"] });
};

/** One finished run: its own figures, and the peak memory of Node and of its largest child. */
async function oneRun() {
  const child = startRun();
  let out = "", err = "", node = 0, largestChild = 0;
  child.stdout.on("data", (b) => { out += b; });
  child.stderr.on("data", (b) => { err += b; });
  const poll = setInterval(() => {
    node = Math.max(node, peakKb(child.pid));
    for (const d of descendants(child.pid)) largestChild = Math.max(largestChild, peakKb(d.pid));
  }, 100);
  const code = await new Promise((r) => child.on("close", r));
  clearInterval(poll);
  if (code !== 0) throw new Error(`the run failed (exit ${code}): ${err.trim().slice(-600)}`);
  const mb = (kb) => (kb ? Math.round(kb / 1024) : null);
  return { ...JSON.parse(out), load1: Number(loadavg()[0].toFixed(1)), peakMB: { node: mb(node), largestChild: mb(largestChild) } };
}

// ── kills ──
function left(dir) {
  let bytes = 0;
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else bytes += statSync(p).size; } };
  const entries = existsSync(dir) ? readdirSync(dir) : [];
  if (entries.length) walk(dir);
  return { entries, bytes };
}
/** Whether a pid is still an extractor (a reused pid is not one). */
const isExtractor = (pid) => processes().some((p) => p.pid === pid && p.cmd.includes("extract_thread.py"));

async function killRuns() {
  rmSync(paths.tmp, { recursive: true, force: true });
  freshCopy();
  const seen = [];
  let missed = 0, afterOneSecond = 0;
  while (seen.length < kills && missed < kills * 3) {
    freshCache();
    const child = startRun();
    child.stdout.resume(); child.stderr.resume();
    const closed = new Promise((r) => child.on("exit", r));
    let extractor = null;
    while (child.exitCode === null && !extractor) {
      extractor = descendants(child.pid).find((p) => p.cmd.includes("extract_thread.py")) ?? null;
      if (!extractor) await sleep(5);
    }
    if (!extractor) { missed++; continue; } // it finished between two looks
    child.kill("SIGKILL");
    await closed;
    seen.push(extractor.pid);
    await sleep(1000);
    if (isExtractor(extractor.pid)) afterOneSecond++;
  }
  await sleep(5000);
  const l = left(paths.tmp);
  return {
    state: STATE.kills, n: seen.length, finishedBeforeTheKill: missed,
    entriesLeft: l.entries.length, bytesLeft: l.bytes,
    extractorsRunningAfter1s: afterOneSecond, extractorsRunningAfter5s: seen.filter(isExtractor).length,
  };
}

// ── figures ──
/** Median, and the 95th percentile by nearest rank (with few samples, the largest). */
function spread(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return { median: s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2), p95: s[Math.ceil(s.length * 0.95) - 1] };
}
function summarise(name, runs) {
  const stages = {};
  for (const k of new Set(runs.flatMap((r) => Object.keys(r.stages)))) stages[k] = spread(runs.map((r) => r.stages[k] ?? 0));
  const max = (f) => { const v = runs.map(f).filter((x) => x !== null); return v.length ? Math.max(...v) : null; };
  return {
    state: STATE[name], n: runs.length, ms: spread(runs.map((r) => r.ms)), stages,
    peakMB: { node: max((r) => r.peakMB.node), largestChild: max((r) => r.peakMB.largestChild) },
    cache: runs[0].cache, threads: runs[0].threads,
    load1: { min: Math.min(...runs.map((r) => r.load1)), max: Math.max(...runs.map((r) => r.load1)) },
    samplesMs: runs.map((r) => r.ms),
  };
}

const samples = Object.fromEntries(CASES.map((c) => [c, []]));
const loadBefore = loadavg().map((x) => Number(x.toFixed(1)));
const started = Date.now();
const timed = CASES.filter((c) => wanted.includes(c));
for (let i = 0; timed.length && i < repeat; i++) {
  // every round starts from an unedited copy and an empty cache; a warm case
  // needs the cold build even when the cold figure was not asked for
  for (const c of CASES) {
    if (c !== "cold" && !timed.includes(c)) continue;
    prepare[c]();
    const r = await oneRun();
    if (timed.includes(c)) samples[c].push(r);
    process.stderr.write(`${c} ${i + 1}/${repeat}: ${r.ms} ms\n`);
  }
}
const killed = wanted.includes("kills") && kills > 0 ? await killRuns() : null;

const git = (...a) => spawnSync("git", ["-C", tool, ...a], { encoding: "utf-8" }).stdout?.trim() ?? "";
const result = {
  project: basename(project), measuredAt: new Date(started).toISOString(), tookMs: Date.now() - started,
  tool: { commit: git("rev-parse", "HEAD"), uncommitted: git("status", "--porcelain", "--", "scripts", "src", ":!scripts/dev") !== "" },
  machine: { cores: cpus().length, loadBefore, loadAfter: loadavg().map((x) => Number(x.toFixed(1))), node: process.version, processesRead: existsSync("/proc/self/stat") },
  cases: Object.fromEntries(timed.map((c) => [c, summarise(c, samples[c])])),
  ...(killed ? { kills: killed } : {}),
};
if (values.out) {
  const file = resolve(values.out);
  const doc = existsSync(file) ? JSON.parse(readFileSync(file, "utf-8")) : {};
  doc.runs = { ...doc.runs, [values.label]: result };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(doc, null, 2) + "\n");
} else process.stdout.write(JSON.stringify(result, null, 2) + "\n");
