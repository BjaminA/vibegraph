// A killed VibeGraph run leaves nothing behind. A hook
// that is too slow is ended with SIGKILL while the thread extractor runs, so no
// `finally` and no signal handler of the Node process can tidy up: what it
// leaves is decided before the kill. 20 folders holding 1.8 GB were left in
// /tmp by one session's hooks in about 75 minutes, and a full /tmp then failed
// commands that had nothing to do with VibeGraph.
//
// This file is also run against the commit before the fix, on its own, so it
// imports only what existed there.
//
//   npm run test:killed-runs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const REGEN = pathToFileURL(resolve("scripts/regen_polyglot.mjs")).href;
const SCRIPTS = resolve("scripts");
const posix = process.platform !== "win32";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let base, tmp, runner, stub;
const saved = Object.fromEntries(["TMPDIR", "TMP", "TEMP"].map((k) => [k, process.env[k]]));
const started = new Set(); // every extractor or stub this file started
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-killed-"));
  tmp = join(base, "tmp");
  mkdirSync(tmp);
  for (const k of Object.keys(saved)) process.env[k] = tmp; // and whatever this file starts
  // Stands in for the extractor: it writes lines without end (slowly, so a
  // failing run cannot fill the disk) and says which process it is.
  stub = join(base, "stub.py");
  writeFileSync(stub, `
import os, sys, time
sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
try:
    import parent_watch
    parent_watch.start()
except ImportError:
    pass
mode, pidfile = sys.argv[1], sys.argv[2]
sys.stdin.read()
if mode == "fail":
    print('{"n":0}', flush=True)
    sys.stderr.write("the stub failed")
    sys.exit(3)
if mode == "ok":
    print('{"n":0}\\n{"n":1}', flush=True)
    sys.exit(0)
n = 0
while True:
    print('{"n":%d}' % n, flush=True)
    if n == 0:
        with open(pidfile + ".part", "w") as f:
            f.write(str(os.getpid()))
        os.replace(pidfile + ".part", pidfile)
    n += 1
    time.sleep(0.02)
`);
  runner = join(base, "runner.mjs");
  writeFileSync(runner, `
import { runLines } from ${JSON.stringify(REGEN)};
const [, , stub, mode, pidfile] = process.argv;
try {
  const items = runLines({ bin: "python3", argv: [stub, mode, pidfile] }, { input: "{}", cwd: process.cwd(), pipeline: {} });
  process.stdout.write(JSON.stringify({ items }));
} catch (e) { process.stdout.write(JSON.stringify({ error: e.message })); }
`);
});
after(() => {
  for (const pid of started) try { process.kill(pid, "SIGKILL"); } catch { /* gone, as it should be */ }
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(base, { recursive: true, force: true });
});

const env = () => ({ ...process.env });
const NODE_ARGS = ["--experimental-strip-types", "--no-warnings"];
/** Alive, and not a zombie waiting for a container's init to collect it. */
function alive(pid) {
  try { process.kill(pid, 0); } catch { return false; }
  try { const s = readFileSync(`/proc/${pid}/stat`, "utf-8"); return s.slice(s.lastIndexOf(")") + 2)[0] !== "Z"; } catch { return !existsSync("/proc/self/stat"); }
}
async function until(what, ok, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (ok()) return;
  assert.fail(`${what}: not within ${ms} ms`);
}
/** Files under the private folder a process still holds open, a deleted one
 *  included: a deleted file keeps its bytes until the last holder ends. */
function heldOpen() {
  const out = [];
  for (const pid of existsSync("/proc/self/fd") ? readdirSync("/proc").filter((p) => /^\d+$/.test(p)) : []) {
    let fds;
    try { fds = readdirSync(`/proc/${pid}/fd`); } catch { continue; } // another user's, or gone
    for (const fd of fds) try { const to = readlinkSync(`/proc/${pid}/fd/${fd}`); if (to.startsWith(tmp)) out.push(`${pid}: ${to}`); } catch { /* closed */ }
  }
  return out;
}

test("ten killed runs leave no entry, no bytes and no extractor", { skip: !posix && "SIGKILL is a POSIX signal" }, async () => {
  const pids = [];
  for (let i = 0; i < 10; i++) {
    const pidfile = join(base, `stub-${i}.pid`);
    const node = spawn(process.execPath, [...NODE_ARGS, runner, stub, "endless", pidfile], { env: env(), stdio: "ignore" });
    const ended = new Promise((r) => node.on("exit", r));
    await until("the stub writes its first line", () => existsSync(pidfile), 60_000);
    const pid = Number(readFileSync(pidfile, "utf-8"));
    pids.push(pid);
    started.add(pid);
    node.kill("SIGKILL");
    await ended;
  }
  assert.deepEqual(readdirSync(tmp), [], "what the killed runs left in the temporary folder");
  await until("every extractor stops once its run has gone", () => !pids.some(alive), 5_000);
  assert.deepEqual(heldOpen(), [], "bytes still held by an open descriptor");
});

test("a run that fails and a run that succeeds leave nothing either", () => {
  const run = (mode) => JSON.parse(spawnSync(process.execPath, [...NODE_ARGS, runner, stub, mode, join(base, "unused")], { env: env(), encoding: "utf-8" }).stdout);
  const were = new Set(readdirSync(tmp));
  const added = () => readdirSync(tmp).filter((e) => !were.has(e));
  assert.match(run("fail").error, /failed: the stub failed$/);
  assert.deepEqual(added(), []);
  assert.deepEqual(run("ok"), { items: [{ n: 0 }, { n: 1 }] });
  assert.deepEqual(added(), []);
});

test("the real extractor stops when its run has gone, even while it waits for input", { skip: !posix && "the parent watch is POSIX only" }, async () => {
  // A third process holds the input open, so the extractor never sees its end.
  // (This one cannot: Node closes a child's input when the child exits.)
  const holder = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: ["ignore", "pipe", "inherit"] });
  started.add(holder.pid);
  const parent = spawn(process.execPath, ["-e", `
    const c = require("node:child_process").spawn("python3", [${JSON.stringify(join(SCRIPTS, "extract_thread.py"))}, "--batch-seeds", "--ndjson"], { stdio: ["inherit", "ignore", "inherit"] });
    process.stdout.write(c.pid + "\\n");
    setInterval(() => {}, 1000);`], { stdio: [holder.stdout, "pipe", "inherit"] });
  holder.stdout.destroy(); // only the extractor's side reads it now
  started.add(parent.pid);
  const pid = Number(await new Promise((r) => parent.stdout.once("data", (b) => r(String(b)))));
  started.add(pid);
  // Ready once its second thread, the watch, is running. Without one this waits
  // its 10 s out, and the assertion below says what is wrong.
  const threads = () => { try { return Number(/^Threads:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, "utf-8"))?.[1]); } catch { return 0; } };
  for (const end = Date.now() + 10_000; Date.now() < end && threads() < 2;) await sleep(50);
  assert.ok(alive(pid), "the extractor waits for its input");
  const ended = new Promise((r) => parent.on("exit", r));
  parent.kill("SIGKILL");
  await ended;
  await until("the extractor stops", () => !alive(pid), 5_000);
  holder.kill("SIGKILL");
});
