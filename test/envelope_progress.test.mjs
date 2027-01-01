// What a stopped build keeps (scripts/envelope_progress.mjs).
// A hook killed at its limit had saved nothing, so on a large project every
// hook started from the same place and none finished. Every stop here happens at
// a named stage or after a counted line, never after a wait.
//
//   npm run test:envelope-progress
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildEnvelopeCached } from "../scripts/envelope_cache.mjs";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";

const posix = process.platform !== "win32";
const CHUNK = 3; // files a parser run reads here: small, so that there are many places to stop
let base, root, cacheDir, python, cut, seen;
const saved = Object.fromEntries(["TMPDIR", "TMP", "TEMP"].map((k) => [k, process.env[k]]));
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-progress-"));
  for (const k of ["TMPDIR", "TMP", "TEMP"]) process.env[k] = base;
  // A python that notes what it runs, and that ends the build half way through
  // the threads when the file `cut` says after how many lines.
  python = join(base, "python");
  cut = join(base, "cut");
  seen = join(base, "ran.log");
  writeFileSync(python, `#!/usr/bin/env python3
import os, signal, subprocess, sys
real = os.environ.get("VG_REAL_PYTHON", "python3")
name = os.path.basename(sys.argv[1]) if len(sys.argv) > 1 else ""
text = sys.stdin.read() if name in ("parse_cst.py", "extract_thread.py") else None
with open(${JSON.stringify(join(base, "ran.log"))}, "a") as f:
    f.write(name + "\\t" + (",".join(l.split("\\t")[0] for l in text.splitlines()) if name == "parse_cst.py" else "") + "\\n")
if name == "extract_thread.py" and os.path.exists(${JSON.stringify(join(base, "cut"))}):
    n = int(open(${JSON.stringify(join(base, "cut"))}).read())
    out = subprocess.run([real, *sys.argv[1:]], input=text, capture_output=True, text=True).stdout.splitlines()
    sys.stdout.write("\\n".join(out[:n]) + "\\n" + out[n][:40])  # and part of the next
    sys.stdout.flush()
    os.kill(os.getppid(), signal.SIGKILL)
    sys.exit(0)
r = subprocess.run([real, *sys.argv[1:]], **({"input": text, "text": True} if text is not None else {}))
sys.exit(r.returncode)
`);
  chmodSync(python, 0o755);
});
after(() => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(base, { recursive: true, force: true });
});
let round = 0;
beforeEach(() => {
  round += 1;
  root = join(base, `project-${round}`);
  cacheDir = join(base, `cache-${round}`);
  cpSync("examples/fleet-telemetry", root, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  rmSync(seen, { force: true });
  rmSync(cut, { force: true });
});

const pipeline = () => (posix ? { pythonBin: python } : {});
const build = (opts = {}) => buildEnvelopeCached(root, { cacheDir, parseChunk: CHUNK, pipeline: pipeline(), ...opts });
const fullBuilds = new Map();
/** A real full build of the project as it is on disk now. One per state: most
 *  tests here start from the same files, so they are compared with one build. */
function full() {
  const state = createHash("sha1");
  const entries = readdirSync(root, { recursive: true, withFileTypes: true }).map((e) => [relative(root, join(e.parentPath, e.name)), e.isFile()]);
  for (const [path, isFile] of entries.sort(([a], [b]) => (a < b ? -1 : 1))) {
    state.update(`${path}\0`).update(isFile ? createHash("sha1").update(readFileSync(join(root, path))).digest("hex") : "folder").update("\0");
  }
  const key = state.digest("hex");
  if (!fullBuilds.has(key)) fullBuilds.set(key, buildPolyglotEnvelope(root, { skipSystem: true }).envelope);
  return fullBuilds.get(key);
}
const equalsFull = (r) => assert.equal(JSON.stringify(r.envelope), JSON.stringify(full()), "byte for byte, key order included");
const progress = () => JSON.parse(readFileSync(join(cacheDir, "progress.json"), "utf-8"));
const blobs = () => readdirSync(join(cacheDir, "blobs")).filter((f) => f.endsWith(".json"));
const linesFiles = () => readdirSync(cacheDir).filter((f) => f.startsWith("lines-"));
class Stop extends Error {}
/** Stop the build as its nth stage of that name starts. */
function stopAt(name, nth = 1) {
  let n = 0;
  assert.throws(() => build({ onStage: (s) => { if (s === name && ++n === nth) throw new Stop(s); } }), Stop, `${name} ${nth}`);
}
/** Every stage a whole build goes through, in order. */
const stageNames = new Map(); // by chunk size: every test starts from the same files
function stagesOf(parseChunk) {
  if (stageNames.has(parseChunk)) return stageNames.get(parseChunk);
  const names = [];
  buildEnvelopeCached(root, { cacheDir: join(base, "stages"), parseChunk, pipeline: pipeline(), onStage: (s) => names.push(s) });
  rmSync(join(base, "stages"), { recursive: true });
  stageNames.set(parseChunk, names);
  return names;
}
/** The build in a process of its own, killed with SIGKILL: at a stage, or by the extractor after `cut` lines. */
function killed(at = null) {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
    import { buildEnvelopeCached } from ${JSON.stringify(pathToFileURL(resolve("scripts/envelope_cache.mjs")).href)};
    let n = 0;
    buildEnvelopeCached(${JSON.stringify(root)}, { cacheDir: ${JSON.stringify(cacheDir)}, parseChunk: ${CHUNK}, pipeline: ${JSON.stringify(pipeline())},
      onStage: () => { if (n++ === ${at}) process.kill(process.pid, "SIGKILL"); } });`], { encoding: "utf-8" });
  assert.equal(r.signal, "SIGKILL", r.stderr);
}

test("a stopped build saves its finished parses", () => {
  stopAt("parse:python", 3);
  const p = progress();
  const python = Object.keys(p.parsed).filter((f) => f.endsWith(".py"));
  assert.equal(python.length, 2 * CHUNK, "two whole runs of the parser");
  for (const x of Object.values(p.parsed)) assert.ok(blobs().includes(`${x.blob}.json`));
  assert.equal(existsSync(join(cacheDir, "meta.json")), false, "nothing says the build is complete");
});

test("the next build does not parse them again", { skip: !posix && "reads what the Python wrapper ran" }, () => {
  stopAt("parse:python", 3);
  const kept = Object.keys(progress().parsed);
  rmSync(seen, { force: true });
  const r = build();
  assert.equal(r.cache.mode, "resumed");
  assert.equal(r.cache.parsed, Object.keys(r.envelope.files).length - kept.length);
  const ran = readFileSync(seen, "utf-8").split("\n").filter((l) => l.startsWith("parse_cst.py")).flatMap((l) => l.split("\t")[1].split(","));
  assert.ok(ran.length > 0);
  assert.deepEqual(ran.filter((f) => kept.includes(f)), []);
  equalsFull(r);
});

test("links and discovery finished before the stop are not done again", () => {
  stopAt("extract");
  const r = build();
  assert.deepEqual([r.cache.parsed, r.cache.linked], [0, []]);
  equalsFull(r);
});

test("threads extracted before the stop are reused", { skip: !posix && "SIGKILL is a POSIX signal" }, () => {
  writeFileSync(cut, "7");
  killed();
  assert.equal(linesFiles().length, 1, "the lines written so far are kept");
  // a second stop, before a thread is written: the seven are not lost with it
  rmSync(cut);
  stopAt("extract");
  writeFileSync(cut, "5");
  killed();
  rmSync(cut);
  const r = build();
  assert.equal(r.cache.extracted, r.envelope.threads.length - 12, "seven, then five more; a line cut short is not one");
  equalsFull(r);
  assert.deepEqual(linesFiles(), []);
  assert.equal(existsSync(join(cacheDir, "progress.json")), false, "a complete build leaves no progress behind");
});

test("progress from another state of the project is not used", { skip: !posix && "SIGKILL is a POSIX signal" }, () => {
  writeFileSync(cut, "20");
  killed();
  rmSync(cut);
  const before = progress();
  // the file every ingest thread walks, and a class every caller may name
  const edited = "telemetry/storage.py";
  appendFileSync(join(root, edited), "\n\ndef vg_added():\n    return open('x').read()\n");
  const r = build();
  assert.equal(r.cache.parsed, 1, "only the edited file");
  assert.deepEqual(r.cache.linked, ["python"]);
  assert.ok(before.done.threads.length === 0 && r.cache.extracted > r.envelope.threads.length - 20, "a kept thread that walks the file is not used");
  equalsFull(r);
  // and none of it under another set of global inputs
  rmSync(cacheDir, { recursive: true });
  stopAt("extract");
  writeFileSync(join(root, "gateway/tsconfig.json"), '{ "compilerOptions": { "baseUrl": "." } }\n');
  const all = build();
  assert.equal(all.cache.parsed, Object.keys(all.envelope.files).length);
  equalsFull(all);
});

test("the finished result equals a full build byte for byte, wherever it was stopped", () => {
  const names = stagesOf(12);
  assert.deepEqual([...new Set(names.map((n) => n.split(":")[0]))], ["parse", "link", "discover", "extract", "write"]);
  const whole = JSON.stringify(full());
  for (let i = 0; i < names.length; i++) {
    rmSync(cacheDir, { recursive: true, force: true });
    let n = 0;
    assert.throws(() => build({ parseChunk: 12, onStage: () => { if (n++ === i) throw new Stop(); } }), Stop);
    const r = build();
    assert.ok(JSON.stringify(r.envelope) === whole, `stopped at ${names[i]}: byte for byte, key order included`);
    const hit = build();
    assert.equal(hit.cache.mode, "hit", `stopped at ${names[i]}`);
    assert.ok(JSON.stringify(hit.envelope) === whole, names[i]);
  }
});

test("a hard kill at each stage, repeated, does not grow the cache without bound", { skip: !posix && "SIGKILL is a POSIX signal" }, () => {
  build();
  const whole = blobs().length;
  const names = stagesOf(12);
  let most = 0;
  for (let turn = 0; turn < 2; turn++) {
    for (let i = 0; i < names.length + 1; i++) {
      // another state each time, so what the last kill left is of no more use
      appendFileSync(join(root, "telemetry/storage.py"), `\n\ndef vg_${turn}_${i}():\n    return ${i}\n`);
      if (i === names.length) writeFileSync(cut, "9"); else rmSync(cut, { force: true });
      const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
        import { buildEnvelopeCached } from ${JSON.stringify(pathToFileURL(resolve("scripts/envelope_cache.mjs")).href)};
        buildEnvelopeCached(${JSON.stringify(root)}, { cacheDir: ${JSON.stringify(cacheDir)}, parseChunk: 12, pipeline: ${JSON.stringify(pipeline())},
          onStage: (s) => { if (s === ${JSON.stringify(names[i] ?? "none")}) process.kill(process.pid, "SIGKILL"); } });`], { encoding: "utf-8" });
      assert.ok(r.signal === "SIGKILL" || r.status === 0, r.stderr);
      most = Math.max(most, blobs().length);
      assert.ok(linesFiles().length <= 1, linesFiles().join());
    }
  }
  // the last complete build, and the one stopped after it: never two of those
  assert.ok(most <= 2 * whole + 5, `${most} blobs at most, ${whole} in a complete cache`);
  rmSync(cut, { force: true });
  equalsFull(build());
  assert.ok(blobs().length <= whole + 5, "a complete build keeps only its own");
  assert.deepEqual(readdirSync(cacheDir).sort(), ["blobs", "meta.json"]);
});

test("two builds at once, each saving as it goes, both give a full build's answer", async () => {
  const script = `
    import { buildEnvelopeCached } from ${JSON.stringify(pathToFileURL(resolve("scripts/envelope_cache.mjs")).href)};
    import { createHash } from "node:crypto";
    const r = buildEnvelopeCached(${JSON.stringify(root)}, { cacheDir: ${JSON.stringify(cacheDir)}, parseChunk: ${CHUNK} });
    process.stdout.write(createHash("sha1").update(JSON.stringify(r.envelope)).digest("hex"));`;
  const one = () => new Promise((done) => {
    const c = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    c.stdout.on("data", (b) => { out += b; });
    c.on("close", () => done(out));
  });
  const said = await Promise.all([one(), one(), one()]);
  const whole = createHash("sha1").update(JSON.stringify(full())).digest("hex");
  assert.deepEqual(said, [whole, whole, whole]);
  const after = buildEnvelopeCached(root, { cacheDir });
  equalsFull(after);
  assert.equal(buildEnvelopeCached(root, { cacheDir }).cache.mode, "hit");
});

test("a deadline that has passed stops the build by name, and one that has not changes nothing", () => {
  // the deadline is also each child's real limit, so it is far above any parse
  const deadline = 1e9;
  let now = 0;
  const opts = { now: () => now, deadline, onStage: (s) => { if (s === "link:python") now = deadline + 1; } };
  assert.throws(() => build(opts), (e) => e.name === "OutOfTime" && e.stage === "link:python");
  const r = build({ now: () => 0, deadline });
  assert.equal(r.cache.parsed, 0, "every parse was kept");
  equalsFull(r);
});

test("a child that outlives the deadline is ended, and the build stops by name", { skip: !posix && "a POSIX stub" }, () => {
  const slow = join(base, "slow-python");
  const pidFile = join(base, "slow.pid");
  writeFileSync(slow, `#!/bin/sh\necho $$ > '${pidFile}'\nexec sleep 600\n`);
  chmodSync(slow, 0o755);
  // The clock is this test's. The parsers before Python have all the time they
  // need, however busy the machine is; the Python one has LIMIT ms, of real time.
  const LIMIT = 2000, deadline = 1e9;
  let now = 0;
  const started = [];
  const onStage = (s) => { started.push(s); if (s === "parse:python") now = deadline - LIMIT; };
  const t = Date.now();
  assert.throws(() => buildEnvelopeCached(root, { cacheDir, pipeline: { pythonBin: slow }, now: () => now, deadline, onStage }), (e) => e.name === "OutOfTime" && e.stage === "parse:python");
  const took = Date.now() - t;
  // This clock had not reached the deadline, so only the end of the child can
  // have stopped the build, and the child would have slept for ten minutes.
  assert.ok(took < 300_000, `${took} ms`);
  assert.equal(started.at(-1), "parse:python", "nothing starts after it");
  // no process id: ended before it could say one
  const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, "utf-8")) : 0;
  if (pid) assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
});
