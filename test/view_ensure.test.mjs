// `view --ensure` / `--stop` (2026-10-26, /vibegraph-control). The pane beside
// a Claude Code chat opens the viewer on what is being discussed, so it must
// find the viewer already serving the project instead of starting one per
// press. Pinned against the built server: the first call starts one in the
// background and records it; the second reuses it; another project on the
// same ports gets its own; a record whose viewer is gone is not trusted; and
// --stop stops only what --ensure started. Needs `npm run build`.
//
//   npm run test:view-ensure
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { probeOtherServer } from "../src/server/serve_address.ts";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const BASE = 4398;
let tmp, a, b, cache;
const env = () => ({ ...process.env, VG_CACHE_DIR: cache, VG_WELCOME: "off" });
const cli = (args) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args], { encoding: "utf-8", env: env(), timeout: 120000 });
const ensure = (root) => { const r = cli(["view", root, "--ensure", "--json", "--port", String(BASE)]); assert.equal(r.status, 0, r.stdout + r.stderr); return JSON.parse(r.stdout); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const started = [];

before(() => {
  assert.ok(existsSync("dist/server.js"), "run `npm run build` first");
  tmp = mkdtempSync(join(tmpdir(), "vg-ensure-"));
  cache = join(tmp, "cache");
  a = join(tmp, "a"); b = join(tmp, "b");
  cpSync("test/fixtures/system/views_demo", a, { recursive: true });
  cpSync("test/fixtures/system/views_demo", b, { recursive: true });
});
after(() => {
  for (const r of [a, b]) cli(["view", r, "--stop"]);
  for (const pid of started) if (alive(pid)) process.kill(pid, "SIGKILL");
  rmSync(tmp, { recursive: true, force: true });
});

test("the first call starts a viewer in the background; the second reuses it", async () => {
  const first = ensure(a);
  started.push(first.pid);
  assert.equal(first.started, true);
  assert.match(first.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal((await probeOtherServer(first.port)).project, first.project);
  assert.ok(alive(first.pid), "it outlives the command that started it");
  const again = ensure(a);
  assert.equal(again.started, false);
  assert.equal(again.url, first.url);
  assert.equal(again.pid, first.pid);
});

test("another project on the same ports gets its own viewer, never this one", () => {
  const theirs = ensure(b);
  started.push(theirs.pid);
  assert.equal(theirs.started, true);
  assert.notEqual(theirs.url, ensure(a).url);
  assert.equal(ensure(b).url, theirs.url);
});

test("--stop stops only what --ensure started; a record whose viewer is gone is not trusted", async () => {
  const before = ensure(a);
  const stop = cli(["view", a, "--stop"]);
  assert.equal(stop.status, 0, stop.stdout + stop.stderr);
  assert.match(stop.stdout, /stopped the viewer/);
  assert.equal(await probeOtherServer(before.port), null);
  assert.equal(alive(before.pid), false);
  // a record left behind by a viewer that died, on a port nothing serves
  const { viewerRecordPath } = await import("../scripts/cli/viewer_record.mjs");
  process.env.VG_CACHE_DIR = cache;
  const rec = viewerRecordPath(a);
  mkdirSync(join(rec, ".."), { recursive: true });
  writeFileSync(rec, JSON.stringify({ pid: 999999, port: BASE + 19, url: `http://127.0.0.1:${BASE + 19}`, project: a, detached: true }));
  const fresh = ensure(a);
  started.push(fresh.pid);
  assert.equal(fresh.started, true, "a dead record is not reused");
  assert.notEqual(fresh.port, BASE + 19);
  const none = cli(["view", join(tmp, "nothing-here"), "--ensure"]);
  assert.equal(none.status, 2);
});

// 2026-12-07, a field report: after an upgrade `--stop` said "it was not
// running" while the old viewer still held its port, so the next --ensure
// started a second one. A viewer is found by its process too.
test("--stop finds a viewer whose record was lost or replaced", { skip: !existsSync("/proc/self/cmdline") && "needs /proc" }, async () => {
  const live = ensure(a);
  started.push(live.pid);
  const { viewerRecordPath } = await import("../scripts/cli/viewer_record.mjs");
  process.env.VG_CACHE_DIR = cache;
  // the record now names a viewer that is gone, on a port nothing serves
  writeFileSync(viewerRecordPath(a), JSON.stringify({ pid: 999999, port: BASE + 19, url: `http://127.0.0.1:${BASE + 19}`, project: a, detached: true }));
  const stop = cli(["view", a, "--stop"]);
  assert.equal(stop.status, 0, stop.stdout + stop.stderr);
  assert.match(stop.stdout, new RegExp(`stopped the viewer.*pid ${live.pid}`));
  assert.equal(alive(live.pid), false, "the viewer the record lost is stopped");
  assert.equal(await probeOtherServer(live.port), null);
  // and with no record at all
  const again = ensure(a);
  started.push(again.pid);
  rmSync(viewerRecordPath(a));
  const stop2 = cli(["view", a, "--stop"]);
  assert.equal(stop2.status, 0, stop2.stdout + stop2.stderr);
  assert.equal(alive(again.pid), false);
  // b's viewer is another project's: never touched
  assert.ok(alive(started[1]), "another project's viewer is left alone");
});
