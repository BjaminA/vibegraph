// A launcher's commands read and edited as bash, AS PART OF the file
// (2026-10-30, scripts/frontends/launch_scripts.mjs through embedded_shell.mjs):
// a Dockerfile's RUN / CMD / ENTRYPOINT, a Procfile's processes, a systemd
// unit's Exec*= lines. Fixture test/fixtures/deploy/launch_demo (its README
// says what each file is for). A launcher is a thread whose hops reach what it
// starts, never a box on the map.
//
//   npm run test:launch-shell
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseFile } from "../scripts/frontends/bash/builder.mjs";
import { LAUNCH_HOSTS } from "../scripts/frontends/launch_scripts.mjs";
import { embeddedHostOf } from "../scripts/frontends/embedded_shell.mjs";
import { walkSources } from "../src/server/source_walk.ts";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { familyOf } from "../src/server/arch_model.ts";
import { LANGUAGES, admissionFor, capabilitiesForPath, monacoLanguageForPath } from "../src/shared/languages.ts";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIX = "test/fixtures/deploy/launch_demo";
const REWRITE = path.join(ROOT, "scripts/frontends/bash/rewrite_bash.mjs");
const parts = (ir) => ir.embedded.scripts.map((s) => [s.part, s.line, s.endLine, s.form ?? null]);

test("the registry's host paths are the readers' own, and every host is bash, editable, shown in its own language", () => {
  const bash = LANGUAGES.find((l) => l.id === "bash");
  for (const [host, re] of Object.entries(LAUNCH_HOSTS)) assert.equal(bash.embeddedAt.find((e) => e.host === host)?.path.source, re.source.replace(/\[\\\\\/\]/g, "\\/"), host);
  for (const [p, host, monaco] of [["Dockerfile", "dockerfile", "dockerfile"], ["svc/app.Dockerfile", "dockerfile", "dockerfile"], ["Procfile", "procfile", "shell"], ["deploy/app.service", "systemd", "ini"], [".github/actions/x/action.yml", "github-action", "yaml"], [".github/workflows/ci.yml", "github-workflow", "yaml"]]) {
    assert.equal(admissionFor(p)?.host, host, p);
    assert.equal(embeddedHostOf(p), host, `${p}: the reader agrees`);
    assert.equal(capabilitiesForPath(p).edit, true, p);
    assert.equal(monacoLanguageForPath(p), monaco, p);
  }
  assert.equal(admissionFor("src/user.service.ts")?.host, undefined, "an Angular service is TypeScript, not a unit");
});

test("a Dockerfile: a continued RUN, a flag, an exec form read as its command line, a shell-form CMD", async () => {
  const { ir, dropped } = await parseFile(path.join(FIX, "Dockerfile"));
  assert.equal(dropped, 0);
  assert.deepEqual(parts(ir), [["RUN at line 4", 4, 5, "shell"], ["RUN at line 7", 7, 7, "shell"], ["ENTRYPOINT at line 8", 8, 8, "exec"], ["CMD at line 9", 9, 9, "shell"], ["RUN at line 10", 10, 12, "shell"], ["HEALTHCHECK CMD at line 13", 13, 13, "shell"]]);
  const at = (line) => ir.nodes.filter((n) => n.line === line).map((n) => [n.funcName, n.args]);
  assert.deepEqual(at(5), [["npm", ["run", "build"]]], "the continuation is one shell line");
  assert.deepEqual(at(7), [["npm", ["test"]]], "--mount is Docker's, not the command's");
  assert.deepEqual(at(8), [["node", ["dist/server.js"]]], "the exec form reads as the command it runs");
  // found on real Dockerfiles: a comment inside a continued RUN does not end it
  assert.deepEqual(at(12), [["adduser", ["-G", "app", "app"]]], "the RUN carries on past its comment");
  assert.equal(at(13)[0]?.[0], "wget", "a HEALTHCHECK's CMD is a shell command");
  const ops = await parseFile(path.join(FIX, "ops.Dockerfile"));
  assert.deepEqual(ops.ir.embedded.skipped.map((s) => s.reason), ["the SHELL is powershell, not sh", "an exec form whose elements are not plain words"]);
});

test("a Procfile's processes and a systemd unit's Exec lines, its prefixes blanked", async () => {
  const proc = (await parseFile(path.join(FIX, "Procfile"))).ir;
  assert.deepEqual(parts(proc), [["web", 1, 1, null], ["worker", 2, 2, null]]);
  const unit = (await parseFile(path.join(FIX, "deploy/app.service"))).ir;
  assert.deepEqual(parts(unit), [["ExecStartPre at line 5", 5, 5, null], ["ExecStart at line 6", 6, 6, null]]);
  assert.equal(unit.nodes.find((n) => n.line === 5).funcName, "/usr/bin/mkdir", "systemd's `-` is not part of the command");
});

test("the walk reads a launcher with a command and leaves one without; each is a thread, never a box; its commands hop", () => {
  const w = walkSources(FIX);
  const read = Object.fromEntries(w.sources.filter((s) => s.admittedBy).map((s) => [s.rel, s.admittedBy]));
  assert.deepEqual(Object.keys(read).sort(), ["Dockerfile", "Procfile", "deploy/app.service"]);
  assert.match(read.Dockerfile, /^6 Docker commands \(lines 4-5, 7-7, 8-8, 9-9, 10-12, 13-13\)$/);
  assert.deepEqual(w.ledger.notRead.find((g) => g.kind === "Dockerfiles")?.examples.sort(), ["docker/Dockerfile.base", "ops.Dockerfile"], "nothing it can read: not read, and said");
  const env = buildPolyglotEnvelope(FIX, { skipSystem: true }).envelope;
  for (const [file, fw] of [["Dockerfile", "docker"], ["Procfile", "procfile"], ["deploy/app.service", "systemd"]]) {
    const ep = env.entryPoints.find((e) => e.id === `${file}:module`);
    assert.deepEqual([ep?.framework, ep?.metadata?.launcher], [fw, true], file);
    assert.equal(familyOf(ep, "bash"), null, `${file} starts a process; it is not one`);
  }
  const hop = (file, line) => buildCrossingIndex(env).all.find((c) => c.file === file && c.line === line)?.targets.map((t) => t.entryPointId);
  assert.deepEqual(hop("Dockerfile", 9), ["scripts/start.sh:module"]);
  assert.deepEqual(hop("Procfile", 2), ["scripts/worker.sh:module"]);
});

// ── editing in place ─────────────────────────────────────────────────────────

const rewrite = (file, op, id, source) => JSON.parse(spawnSync(process.execPath, [REWRITE, file, op, id], { input: source ?? "", encoding: "utf-8" }).stdout);
function copy(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-launch-edit-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(FIX, dir, { recursive: true });
  return (rel) => path.join(dir, rel);
}

test("a RUN, a CMD, a Procfile process and an Exec line are edited where they stand", (t) => {
  const at = copy(t);
  const before = fs.readFileSync(at("Dockerfile"), "utf-8");
  assert.deepEqual(rewrite(at("Dockerfile"), "replace_node", "module/npm.call@1", "npm run build -- --prod\n"), { success: true, formatted: false });
  assert.equal(rewrite(at("Dockerfile"), "replace_node", "module/scripts_start_sh.call", "./scripts/start.sh --port 9090\n").success, true);
  assert.equal(fs.readFileSync(at("Dockerfile"), "utf-8"), before.replace("    npm run build\n", "    npm run build -- --prod\n").replace("--port 8080", "--port 9090"));
  assert.equal(rewrite(at("Procfile"), "replace_node", "module/scripts_worker_sh.call", "./scripts/worker.sh --queue jobs --once\n").success, true);
  assert.match(fs.readFileSync(at("Procfile"), "utf-8"), /^worker: \.\/scripts\/worker\.sh --queue jobs --once$/m);
  assert.equal(rewrite(at("deploy/app.service"), "replace_node", "module/usr_bin_mkdir.call", "/usr/bin/mkdir -p /var/lib/app/data\n").success, true);
  assert.match(fs.readFileSync(at("deploy/app.service"), "utf-8"), /^ExecStartPre=-\/usr\/bin\/mkdir -p \/var\/lib\/app\/data$/m, "the prefix kept");
});

test("an edit that would end a continuation, add a line, or touch an exec form is refused; nothing is written", (t) => {
  const at = copy(t);
  const docker = fs.readFileSync(at("Dockerfile"), "utf-8"), proc = fs.readFileSync(at("Procfile"), "utf-8");
  const cont = rewrite(at("Dockerfile"), "insert_after", "module/npm.call@1", "npm prune\n");
  assert.match(cont.error, /reaches outside the script/, "after the last continued line, a new line is a new instruction");
  assert.match(rewrite(at("Dockerfile"), "replace_node", "module/node.call", "node dist/main.js\n").error, /an exec form is JSON/);
  assert.match(rewrite(at("Procfile"), "replace_node", "module/node.call", "a\nb\n").error, /reaches outside the script/, "a Procfile command is one line");
  assert.match(rewrite(at("Dockerfile"), "replace_module_body", "module", "echo x\n").error, /would replace the file around them/);
  assert.equal(fs.readFileSync(at("Dockerfile"), "utf-8"), docker);
  assert.equal(fs.readFileSync(at("Procfile"), "utf-8"), proc);
});
