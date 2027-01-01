// A GitHub workflow's `run:` scripts read and edited as bash, AS PART OF the
// workflow file (2026-10-30, scripts/frontends/ci_scripts.mjs; the bash
// frontend, discoverer and rewriter). Fixture test/fixtures/deploy/workflow_demo
// (its README says what each step is for). The last tests drive a real server:
// the editor's open and save reach the file by language, behind the capability
// gate, through the bash chokepoint.
//
//   npm run test:workflow-shell
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { WebSocket } from "ws";
import { parseFile } from "../scripts/frontends/bash/builder.mjs";
import { workflowScripts } from "../scripts/frontends/ci_scripts.mjs";
import { walkSources } from "../src/server/source_walk.ts";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { capabilitiesForPath, languageForPath, monacoLanguageForPath } from "../src/shared/languages.ts";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIX = "test/fixtures/deploy/workflow_demo";
const WF = ".github/workflows/release.yml";
const REWRITE = path.join(ROOT, "scripts/frontends/bash/rewrite_bash.mjs");
const at = (ir, line) => ir.nodes.filter((n) => n.line === line);

test("the run scripts parse as bash where they sit: lines, skipped steps, assumed shells, expressions as written", async () => {
  const { ir } = await parseFile(path.join(FIX, WF));
  assert.equal(ir.embedded.host, "github-workflow");
  assert.deepEqual(ir.embedded.scripts.map((s) => [s.job, s.step, s.line, s.endLine]), [["build", 1, 10, 13], ["build", 2, 15, 15], ["build", 3, 18, 21], ["windows", 1, 27, 27], ["matrix", 0, 31, 31], ["matrix", 1, 32, 32], ["deploy", 1, 42, 43]]);
  assert.deepEqual(ir.embedded.skipped.map((s) => [s.job, s.reason]), [["windows", "its shell is pwsh, not bash or sh"]]);
  assert.ok(ir.embedded.scripts.filter((s) => s.job === "matrix").every((s) => s.assumedShell), "a runs-on the file computes is taken as bash, said so");
  assert.equal(at(ir, 13)[0].funcName, "curl");
  assert.equal(at(ir, 13)[0].effectKind, "http");
  assert.equal(at(ir, 31)[0].funcName, "${{ matrix.cmd }}", "an expression in command position reads as written");
  assert.ok(at(ir, 12)[0].args.includes('"${{ github.sha }}"'));
  assert.ok(!(ir.envReads ?? []).some((r) => /^_+$/.test(r.name)), "the masking names nothing");
  assert.equal(ir.shebang, undefined);
});

test("each step is a shell of its own: a call links to its own step's function, never another's", async () => {
  const { ir } = await parseFile(path.join(FIX, WF));
  const refs = ir.edges.filter((e) => e.type === "reference");
  const v1 = at(ir, 21).find((n) => n.funcName === "notes"), v2 = at(ir, 32).find((n) => n.funcName === "notes");
  assert.ok(refs.some((e) => e.source === v1.id && e.target === "module/notes.fn"));
  assert.ok(!refs.some((e) => e.source === v2.id), "notes v2 runs in the matrix job, which defines no notes");
});

test("the walk admits the workflow, the pipeline seeds it, and its script hops to the project's own", () => {
  const w = walkSources(FIX);
  const src = w.sources.find((s) => s.rel === WF);
  assert.equal(src?.langId, "bash");
  assert.match(src.admittedBy, /^7 run scripts \(lines 10-13, 15-15/);
  assert.ok(w.ledger.pages.some((p) => p.file === WF && p.lines === 14));
  assert.ok(!w.ledger.notRead.some((g) => g.examples.includes(WF)), "no longer in the not-read ledger");
  const env = buildPolyglotEnvelope(FIX, { skipSystem: true }).envelope;
  const ep = env.entryPoints.find((e) => e.id === `${WF}:module`);
  assert.deepEqual([ep?.kind, ep?.framework, ep?.metadata?.triggers], ["cli", "github-actions", ["push"]]);
  const thread = env.threads.find((t) => t.entryPointId === ep.id);
  assert.ok(thread.nodes.some((n) => n.kind === "dynamic" && n.label === "${{ matrix.cmd }}"));
  const hop = buildCrossingIndex(env).all.find((c) => c.kind === "command" && c.file === WF);
  assert.equal(hop?.line, 15);
  assert.deepEqual(hop.targets.map((t) => t.entryPointId), ["scripts/release.sh:module"]);
});

test("the registry: a workflow is bash, editable, shown as YAML; a page stays read-only; other YAML is no one's", () => {
  assert.equal(languageForPath(WF)?.id, "bash");
  assert.equal(capabilitiesForPath(WF).edit, true);
  assert.equal(capabilitiesForPath(WF).run, false);
  assert.equal(capabilitiesForPath("web/index.html").edit, false);
  assert.equal(monacoLanguageForPath(WF), "yaml");
  assert.equal(languageForPath("deploy/config.yml"), null);
});

test("a composite action is read like a workflow's steps; a step that uses it hops there; an ssh deploy's script is shell, remote", async () => {
  const ACTION = ".github/actions/setup/action.yml";
  const { ir } = await parseFile(path.join(FIX, ACTION));
  assert.equal(ir.embedded.host, "github-action");
  assert.deepEqual(ir.embedded.scripts.map((s) => [s.job, s.step, s.line, s.endLine]), [["runs", 0, 8, 9]]);
  assert.deepEqual(ir.embedded.skipped.map((s) => s.reason), ["a composite action's step names no shell"]);
  const wf = (await parseFile(path.join(FIX, WF))).ir;
  const ssh = wf.embedded.scripts.find((s) => s.input === "script");
  assert.deepEqual([ssh.action, ssh.remote, ssh.line], ["appleboy/ssh-action", true, 42]);
  assert.deepEqual(wf.embedded.uses, [{ job: "deploy", step: 0, line: 36, ref: "./.github/actions/setup" }]);
  const env = buildPolyglotEnvelope(FIX, { skipSystem: true }).envelope;
  assert.equal(env.entryPoints.find((e) => e.id === `${ACTION}:module`)?.framework, "github-action");
  const hops = buildCrossingIndex(env).all.filter((c) => c.kind === "command" && c.file === WF);
  assert.deepEqual(hops.find((c) => c.line === 36)?.targets.map((t) => t.entryPointId), [`${ACTION}:module`], "uses: ./ hops to the action");
  assert.deepEqual(hops.find((c) => c.line === 43)?.targets.map((t) => t.entryPointId), ["scripts/release.sh:module"], "the remote script runs the project's script");
});

// ── editing in place: the rewriter ───────────────────────────────────────────

function copy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-wf-edit-"));
  fs.cpSync(FIX, dir, { recursive: true });
  return { dir, file: path.join(dir, WF) };
}
const rewrite = (file, op, id, source) => JSON.parse(spawnSync(process.execPath, [REWRITE, file, op, ...(id ? [id] : [])], { input: source ?? "", encoding: "utf-8" }).stdout);
const steps = (text) => parseDocument(text).toJS().jobs;

test("replace, insert, a function body and delete land in the block at its indent; the YAML and the other steps hold", (t) => {
  const { dir, file } = copy();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const before = fs.readFileSync(file, "utf-8");
  assert.deepEqual(rewrite(file, "replace_node", "module/curl.call", "curl -fsS --retry 3 https://status.example.test/ping\n"), { success: true, formatted: false });
  assert.equal(rewrite(file, "insert_after", "module/npm.call@1", "echo built\n").success, true);
  assert.equal(rewrite(file, "replace_function_body", "module/notes.fn", 'notes() {\n  echo "notes for $1"\n  echo "done"\n}\n').success, true);
  assert.equal(rewrite(file, "delete_node", "module/npm.call").success, true);
  const after = fs.readFileSync(file, "utf-8");
  const doc = parseDocument(after);
  assert.equal(doc.errors.length, 0);
  assert.equal(steps(after).build.steps[1].run, 'set -eu\nnpm run build -- --sha "${{ github.sha }}"\necho built\ncurl -fsS --retry 3 https://status.example.test/ping\n');
  assert.equal(steps(after).build.steps[3].run, 'notes() {\n  echo "notes for $1"\n  echo "done"\n}\nnotes v1\n');
  for (const job of ["windows", "matrix"]) assert.deepEqual(steps(after)[job], steps(before)[job], `${job} untouched`);
  assert.equal(steps(after).build.steps[2].run, steps(before).build.steps[2].run);
});

test("an ssh deploy's script and a composite action's step are edited in place too", (t) => {
  const { dir, file } = copy();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(rewrite(file, "replace_node", "module/scripts_release_sh.call@1", './scripts/release.sh "${{ github.ref_name }}" --remote\n').success, true);
  assert.equal(steps(fs.readFileSync(file, "utf-8")).deploy.steps[1].with.script, 'cd /srv/app\n./scripts/release.sh "${{ github.ref_name }}" --remote\n');
  const action = path.join(dir, ".github/actions/setup/action.yml");
  assert.equal(rewrite(action, "replace_node", "module/npm.call", "npm ci --ignore-scripts\n").success, true);
  assert.match(parseDocument(fs.readFileSync(action, "utf-8")).toJS().runs.steps[0].run, /^npm ci --ignore-scripts\n/);
});

test("an edit that would break the YAML, or replace it, is refused and nothing is written", (t) => {
  const { dir, file } = copy();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const before = fs.readFileSync(file, "utf-8");
  // `: ` in a one-line plain scalar makes it a mapping
  const colon = rewrite(file, "replace_node", "module/scripts_release_sh.call", "echo tag: done\n");
  assert.equal(colon.errorKind, "parse_error");
  assert.match(colon.error, /breaks the file's YAML/);
  // two lines where the runner reads one plain line: the step's script would fold
  const fold = rewrite(file, "replace_node", "module/scripts_release_sh.call", "echo one\necho two\n");
  assert.equal(fold.errorKind, "parse_error", JSON.stringify(fold));
  const module = rewrite(file, "replace_module_body", null, "echo x\n");
  assert.equal(module.errorKind, "wrong_node_kind");
  assert.match(module.error, /would replace the file around them/);
  assert.equal(fs.readFileSync(file, "utf-8"), before, "nothing was written");
  assert.equal(workflowScripts(before).scripts.length, 7);
});

// ── the same, through the server: the editor's open and save ──────────────────

const PORT = 4397;
let server = null, ws = null, live = null;
const pending = new Map();
const waitFor = (type, ms = 30_000) => new Promise((resolve, reject) => {
  const q = pending.get(type) ?? []; pending.set(type, q);
  const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), ms);
  q.push((p) => { clearTimeout(timer); resolve(p); });
});
const send = (type, payload) => ws.send(JSON.stringify({ type, payload }));

before(async () => {
  live = copy();
  server = spawn("node", [path.join(ROOT, "dist", "server.js"), live.dir], { env: { ...process.env, PORT: String(PORT), PYTHONPATH: path.join(ROOT, ".pydeps") }, cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (d) => { if (d.toString().includes("VibeGraph is running!")) resolve(); });
    server.on("exit", (c) => reject(new Error(`server exited early (${c})`)));
    setTimeout(() => reject(new Error("server boot timeout")), 20_000);
  });
  ws = new WebSocket(`ws://localhost:${PORT}`);
  ws.on("message", (raw) => { const m = JSON.parse(raw.toString()); const q = pending.get(m.type); if (q?.length) q.shift()(m.payload); });
  await new Promise((resolve, reject) => { ws.on("open", resolve); ws.on("error", reject); });
  await waitFor("project-update");
});
after(() => { ws?.close(); server?.kill(); if (live) fs.rmSync(live.dir, { recursive: true, force: true }); });

test("the editor opens a step's command and saves it into the workflow, through the bash chokepoint", async () => {
  const opened = waitFor("edit-node-source");
  send("edit-node-open", { nodeId: "module/curl.call", filePath: WF });
  const o = await opened;
  assert.equal(o.error, undefined, o.error);
  assert.match(o.source, /curl -fsS https:\/\/status\.example\.test\/ping/);
  const saved = waitFor("edit-node-saved");
  send("edit-node-save", { nodeId: "module/curl.call", filePath: WF, newSource: o.source.replace("curl -fsS", "curl -fsS --retry 3") });
  const s = await saved;
  assert.equal(s.success, true, s.error);
  const text = fs.readFileSync(live.file, "utf-8");
  assert.equal(parseDocument(text).errors.length, 0);
  assert.match(text, /\n {10}curl -fsS --retry 3 https:\/\/status\.example\.test\/ping\n/, "at the block's indent");
});

test("a save that would break the workflow comes back refused, the file unchanged", async () => {
  const before = fs.readFileSync(live.file, "utf-8");
  const saved = waitFor("edit-node-saved");
  send("edit-node-save", { nodeId: "module/scripts_release_sh.call", filePath: WF, newSource: "echo tag: done" });
  const s = await saved;
  assert.equal(s.success, false);
  assert.match(String(s.error), /YAML/);
  assert.equal(fs.readFileSync(live.file, "utf-8"), before);
});
