// Declared, deployed and running, compared (2026-10-23,
// src/server/host_observed.ts, from a field review: the architecture said a
// process listens on 3542, no deploy started it, and the host had it bound to
// every interface). The host's state is SAVED output
// (test/fixtures/trust/host_outputs); nothing here runs a host command. The
// code is test/fixtures/trust/exposure_demo, copied, with a deploy step added.
//
//   npm run test:host
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseSs, parsePm2, parseSystemctl, parseDocker, deployStarts } from "../src/server/host_observed.ts";
import { observeHost, runHost } from "../scripts/cli/host.mjs";
import { projectFindings } from "../scripts/findings.mjs";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";

const SAVED = resolve("test/fixtures/trust/host_outputs");
let tmp, root, cache;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-host-"));
  cache = join(tmp, "cache");
  process.env.VG_CACHE_DIR = cache;
  root = join(tmp, "p");
  cpSync("test/fixtures/trust/exposure_demo", root, { recursive: true });
  appendFileSync(join(root, ".github", "workflows", "deploy.yml"), "      - name: restart the api\n        run: pm2 restart reports-api\n");
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["add", "-A"], { cwd: root });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "b"], { cwd: root });
});
after(() => { rmSync(tmp, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("the adapters read each tool's own output", () => {
  const ss = parseSs(readFileSync(join(SAVED, "ss.txt"), "utf-8"));
  assert.deepEqual(ss.map((l) => `${l.host}:${l.port}/${l.process}`), ["0.0.0.0:3542/node", "127.0.0.1:5432/postgres", "0.0.0.0:22/sshd"]);
  assert.equal(parsePm2(readFileSync(join(SAVED, "pm2.json"), "utf-8"))[0].script, "/srv/app/mcp/build/http.js");
  assert.deepEqual(parseSystemctl(readFileSync(join(SAVED, "systemctl.txt"), "utf-8")).map((p) => p.name), ["ssh", "postgresql"]);
  assert.deepEqual(parseDocker(readFileSync(join(SAVED, "docker.txt"), "utf-8")).listeners, [{ host: "0.0.0.0", port: 9100, process: "metrics" }]);
  assert.deepEqual(deployStarts([{ file: "w.yml", line: 3, kind: "step", name: "run", detail: "pm2 restart reports-api && systemctl restart worker.service" }]).map((d) => d.name), ["reports-api", "worker"]);
  const obs = observeHost({ from: SAVED });
  assert.ok(obs.sources.every((s) => s.ok));
  // M-DECLARED.4 made crontab a source; the saved outputs must carry it
  assert.deepEqual(obs.cron.map((j) => [j.schedule, j.cd]), [["15 3 * * *", "/srv/app"]]);
});

test("bound wider than configured, running but not deployed, older than its code, declared but not running", () => {
  const r = runHost([root, "--from", SAVED]);
  assert.equal(r.exitCode, 1);
  assert.match(r.text, /\[HIGH\] mcp\/http\.ts's server is bound to every interface on port 3542, wider than its configuration says/);
  assert.match(r.text, /configured: 0\.0\.0\.0 \(the code's default at mcp\/http\.ts:19\); 127\.0\.0\.1 \(written into mcp\/\.env/);
  assert.match(r.text, /\[REVIEW\] pm2 runs mcp-http \(mcp\/http\.ts\), which no committed deploy starts/);
  assert.match(r.text, /\[REVIEW\] mcp-http has run since before mcp\/http\.ts last changed/);
  assert.match(r.text, /\[REVIEW\] reports-api is started by pm2 in a deploy step .* and is not running/);
  assert.ok(existsSync(join(root, ".vibegraph", "host.json")), "kept for the findings list");
  assert.match(readFileSync(join(root, ".vibegraph", ".gitignore"), "utf-8"), /^host\.json$/m, "local runtime data, never committed");
});

test("the saved observation is a findings producer", () => {
  const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  const drift = projectFindings(env, root).filter((f) => f.producer === "drift");
  assert.ok(drift.some((f) => f.severity === "high" && /wider than its configuration says/.test(f.title)));
  assert.ok(drift.every((f) => f.evidence.some((e) => /observed on the host at/.test(e))));
});
