// Run from source with npm run test:work-cli. The installed CLI is exercised
// separately in cli_pack.test.mjs. No paid model, network or real repository writes.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { runWork } from "../scripts/cli/work.mjs";
import { schedule, roadmap } from "../scripts/cli/work_schedule.mjs";

const worker = (id, reads, writes, needs = [], status = "pending") => ({ id, needs, reads, writes, status });
const run = (...workers) => schedule({ version: "1", workers, parallel: 3 });
const a = worker("a", ["common"], ["app.py"]);
const b = worker("b", ["common"], ["db.py"]);
const c = worker("c", [], ["ui.ts"], ["a"]);

test("reserves lanes in order, accepts shared reads, detects both directions of read/write and write/write", () => {
  const d = worker("d", ["app.py"], ["else"]);
  const e = worker("e", [], ["app.py"]);
  assert.deepEqual(run(a, b, c, d, e), {
    ready: ["a", "b"], blocked: [
      { id: "c", reason: "dependency", missing: ["a"] },
      { id: "d", reason: "read-write", file: "app.py", with: "a" },
      { id: "e", reason: "write-write", file: "app.py", with: "a" },
    ], active: [], parallel: 3, unknown: [], conflicts: [],
  });
  assert.deepEqual(run(d, a).ready, ["d"]);
  assert.deepEqual(run(c, { ...a, status: "done" }).ready, ["c"]);
  assert.deepEqual(run(c, { ...a, status: "failed" }).ready, []);
  assert.equal(schedule({ version: "1", workers: [a, b] }).blocked[0].reason, "capacity");
});

test("active reviews retain scope, unknown reads are not empty reads and live conflicts freeze dispatch", () => {
  const review = { ...a, status: "awaiting-review" };
  const reader = worker("read", ["app.py"], [], [], "running");
  assert.deepEqual(run(a, reader).ready, []);
  assert.deepEqual(run(review, b).ready, ["b"]);
  const conflict = run(review, reader, b);
  assert.deepEqual(conflict.ready, []);
  assert.equal(conflict.conflicts[0].file, "app.py");
  assert.deepEqual(run(a, { ...b, reads: null }).unknown, ["b"]);
  assert.equal(run({ ...review, writes: null }, b).blocked[0].reason, "unknown-active-scope");
});

test("reject dangling IDs, cycles, inconsistent states, unknown keys and ambiguous paths", () => {
  assert.throws(() => run(c), /missing dependency/);
  assert.throws(() => run(c, { ...a, needs: ["c"] }), /cycle/);
  assert.throws(() => run(a, a), /duplicate/);
  assert.throws(() => run(a, { ...c, status: "done" }), /unsatisfied/);
  assert.throws(() => run({ ...b, write: [] }), /unknown field/);
  assert.throws(() => run({ ...b, writes: undefined }), /file paths/);
  for (const f of ["../other", "/root", "C:/root", "dir//f", "dir/./f", ".git/config", "dir\\f", "*.ts"]) {
    assert.throws(() => run({ ...b, writes: [f] }), /project-relative/);
  }
});

test("roadmap exposes all possible next stages and retains failed, gated and skipped prerequisites", () => {
  const stage = (id, needs = [], status = "pending") => ({ id, needs, status, capability: id, groundedIn: null });
  const plan = { version: "1", drafted: true, description: "demo", items: [
    stage("foundation", [], "built"), stage("repair", ["foundation"]), stage("ai", ["repair"]), stage("ui"),
  ] };
  assert.deepEqual(roadmap(plan).ready, ["repair", "ui"]);
  for (const status of ["skipped", "failed", "gated", "drafting"]) {
    plan.items[1].status = status;
    assert.deepEqual(roadmap(plan).blocked, [{ id: "ai", missing: ["repair"] }]);
    assert.deepEqual(roadmap(plan).ready, ["ui"]);
  }
  plan.items[1].status = "built";
  assert.deepEqual(roadmap(plan).ready, ["ai", "ui"]);
  plan.items[1].needs = ["ai"];
  assert.throws(() => roadmap(plan), /not declared earlier/);
});

function project(t, src) {
  const temp = mkdtempSync(join(tmpdir(), "work-cli-"));
  const root = join(temp, "project"), prior = process.cwd();
  const prevCache = process.env.VG_CACHE_DIR;
  t.after(() => {
    process.chdir(prior);
    if (prevCache === undefined) delete process.env.VG_CACHE_DIR; else process.env.VG_CACHE_DIR = prevCache;
    rmSync(temp, { recursive: true, force: true });
  });
  process.env.VG_CACHE_DIR = join(temp, "cache");
  cpSync(src, root, { recursive: true, filter: (f) => !f.endsWith("/knowledge") });
  process.chdir(root);
  const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=fixture@example.org",
    "-c", "commit.gpgSign=false", ...args], { encoding: "utf8" }).trim();
  git("init", "-q"); git("add", "."); git("commit", "-qm", "base");
  function input(name, data) {
    const path = join(temp, name);
    writeFileSync(path, JSON.stringify(data));
    return path;
  }
  function report(...args) {
    const r = runWork(args);
    assert.equal(r.exitCode, 0, r.text);
    return JSON.parse(r.text);
  }
  return { git, input, report, base: git("rev-parse", "HEAD") };
}

test("analysis preserves task, externalises dependencies and reports no match, no Git writes, no fake success", (t) => {
  const { report, input, base, git } = project(t, "test/fixtures/threads/flask_demo");
  const task = "Improve things";
  const request = input("task", { version: "1", task });
  const empty = report("analyse", "--task", request);
  assert.equal(empty.empty.cause, "names-no-code");
  assert.deepEqual(empty.packets, []);
  const analysis = report("analyse", "--task", input("task2", { version: "1", task, anchors: ["app.py", "db.py"] }));
  assert.equal(analysis.task, task);
  assert.deepEqual(analysis.revision, { head: base, dirty: false, prefix: "" });
  assert.ok(analysis.packets.some((p) => p.needs.length));
  for (const p of analysis.packets) {
    assert.ok(p.needs.every((id) => analysis.packets.some((other) => other.id === id)));
    assert.ok(p.acceptance.invariants.length);
  }
  assert.equal(existsSync(".vibegraph/knowledge"), false);
  const packet = input("packet", { version: "1", id: "a", base, writes: ["app.py"] });
  const before = input("before", analysis);
  const verify = () => report("verify", "--packet", packet, "--baseline", before);
  assert.equal(verify().result, "no-change");
  for (const revision of [{ ...analysis.revision, prefix: "sub/" }, { ...analysis.revision, dirty: true }]) {
    assert.equal(runWork(["verify", "--packet", packet, "--baseline", input("wrong", { ...analysis, revision })]).exitCode, 2);
  }
  writeFileSync("app.py", readFileSync("app.py", "utf8").replace("get_user_route(uid)", "get_user_route(uid, other)"));
  git("add", "app.py"); git("commit", "-qm", "edit");
  const edited = verify();
  assert.equal(edited.result, "review");
  assert.equal(edited.checks.exitCode, 3);
  assert.equal(edited.testsExecuted, false);
  assert.ok(edited.contracts.some((e) => e.differences?.some((d) => d.field === "params")));
  assert.deepEqual(edited.changed, ["app.py"]);
  assert.deepEqual(edited.affected.changed, ["app.py"]);
  renameSync("cli.py", "cli renamed.py");
  git("add", "cli.py", "cli renamed.py");
  writeFileSync("new → name.md", "extra");
  const outside = verify();
  assert.deepEqual(outside.outside, ["cli renamed.py", "cli.py", "new → name.md"]);
  assert.equal(outside.result, "out-of-scope");
  assert.equal(outside.revision.dirty, true);
  assert.equal(runWork(["verify", "--packet", packet, "--baseline", input("dirty", { ...analysis, revision: outside.revision })]).exitCode, 2);
  assert.equal(runWork(["verify", "--packet", input("bad", { version: "1", id: "x", base: "--help", writes: [] })]).exitCode, 2);
  assert.equal(runWork(["analyse", "--task", input("bad-version", { version: 1, task })]).exitCode, 2);
});

test("a real rule violation is visible even for an in-scope change", (t) => {
  const { report, input, base } = project(t, "examples/fleet-telemetry");
  const file = "telemetry/alerts.py";
  writeFileSync(file, readFileSync(file, "utf8") + '\n\ndef bad(reading: dict) -> None:\n    notify({"device_id": reading["device_id"], "message": "region changed"})\n');
  const result = report("verify", "--packet", input("packet", { version: "1", id: "x", base, writes: [file] }));
  assert.equal(result.result, "violated");
  assert.ok(result.checks.results.some((r) => r.id === "c3" && r.verdict === "violated"));
  assert.equal(result.contracts, null);
});
