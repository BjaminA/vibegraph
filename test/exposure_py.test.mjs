// Exposure, read the way a Python platform serves (2026-11-03, M-DECLARED.5).
// A field review on a Python research platform: a service that defaults to
// 127.0.0.1 and refuses any other host was flagged; two servers written
// `HTTPServer((a.host, a.port), H).serve_forever()` and a dashboard's
// `python -m http.server --bind 127.0.0.1` were missed; and the one port
// bound to every interface on the host belonged to a daemon no file starts.
// Now: the parser keeps a chain's first call (chainHead), a bind host is read
// through an argparse / parameter / click default, a refusal guard makes it
// loopback, server command lines are servers, and a saved host observation's
// wide listener nothing explains is a review finding.
// Fixture test/fixtures/declared/serve_demo.
//
//   npm run test:exposure-py
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { exposureReport } from "../src/server/exposure.ts";
import { serverOfCommand } from "../src/server/command_servers.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/declared/serve_demo");
let env, report;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope;
  report = exposureReport(env, { root: FIXTURE });
});
const at = (file) => report.listeners.filter((l) => l.file === file);

test("a server made and served in one chained expression is found, its bind read from the option's default", () => {
  const [embed] = at("svc/embed_service.py");
  assert.ok(embed, report.listeners.map((l) => l.file).join(", "));
  assert.equal(embed.framework, "http.server");
  assert.deepEqual(embed.host.values.map((v) => v.value), ["0.0.0.0"]);
  assert.match(embed.host.values[0].from, /the --host option's default/);
  assert.deepEqual(embed.port.values.map((v) => v.value), ["8200"]);
  assert.equal(embed.exposure, "all-interfaces");
});

test("a guard that refuses any host but loopback makes the server loopback; it is not flagged", () => {
  const [model] = at("svc/model_service.py");
  assert.equal(model.exposure, "loopback");
  assert.match(model.host.values[0].from, /model_service\.py:\d+ refuses any host but loopback/);
  assert.ok(!report.findings.some((f) => f.file === "svc/model_service.py"));
});

test("server command lines are servers, each with its tool's documented default and the flags that change it", () => {
  const [dash] = at("dashboard/run.sh");
  assert.deepEqual([dash?.framework, dash?.exposure, dash?.port.values[0].value], ["http.server", "loopback", "8050"]);
  const [web] = at("Procfile");
  assert.deepEqual([web?.framework, web?.exposure, web?.port.values[0].value], ["gunicorn", "all-interfaces", "8000"]);
  assert.equal(serverOfCommand("python3 -m http.server", "x.sh", 1).exposure, "all-interfaces", "http.server binds every interface unless --bind");
  assert.equal(serverOfCommand("uvicorn app:api", "x.sh", 1).exposure, "loopback");
  assert.equal(serverOfCommand("jupyter lab --ip 0.0.0.0 --port 9999", "x.sh", 1).port.values[0].value, "9999");
  assert.equal(serverOfCommand("python3 jobs/x.py", "x.sh", 1), null);
});

test("a returned chained call keeps its first call's URL, so the system tier can name its host", () => {
  const node = { type: "return_stmt", callTarget: "requests.get().json", chainHead: { callee: "requests.get", args: ['"https://api.example.com/v1/x"', "5"] } };
  const r = spawnSync("python3", ["-c", "import json,sys; from effect_target import url_host; print(json.dumps(url_host(json.load(sys.stdin))))"], { cwd: join(ROOT, "scripts"), input: JSON.stringify(node), encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), ["api.example.com", "high"]);
});

test("a saved host observation's wide listener that no project file starts is a review finding; one the project explains is not", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-exposure-"));
  try {
    cpSync(FIXTURE, tmp, { recursive: true });
    mkdirSync(join(tmp, ".vibegraph"), { recursive: true });
    writeFileSync(join(tmp, ".vibegraph/host.json"), JSON.stringify({
      at: "2026-11-03T12:00:00.000Z", processes: [], sources: [{ tool: "ss", ok: true }],
      listeners: [{ host: "0.0.0.0", port: 4002, process: "gateway-daemon" }, { host: "0.0.0.0", port: 8200 }, { host: "127.0.0.1", port: 8100 }],
    }));
    const r = exposureReport(env, { root: tmp });
    const host = r.findings.filter((f) => f.file === "(this host)");
    assert.deepEqual(host.map((f) => [f.severity, f.listener.port.values.map((v) => v.value), f.listener.framework]), [["review", ["4002"], "gateway-daemon"]], "one finding for the host, the port the project explains left out");
    assert.match(host[0].why[0], /no file in the project starts, observed .*0\.0\.0\.0:4002 \(gateway-daemon\)/);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
