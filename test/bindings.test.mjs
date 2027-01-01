// What value a configured name has (2026-10-23, src/shared/bindings.ts, from a
// field review: a server's bind host, its port and a launch's program came
// from the environment; the deploy files said what they were, and nothing put
// the values back, so a code default of 0.0.0.0 that disagreed with the
// 127.0.0.1 a deploy step wrote went unnoticed). Fixture
// test/fixtures/trust/config_demo (no `.env*` file: those are never read, and
// an example template's case is a unit test below).
//
//   npm run test:bindings
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { readEnvDeclarations, keptValue } from "../src/server/env_declarations.ts";
import { resolveBindings, envNamesIn, describeBinding } from "../src/shared/bindings.ts";
import { buildEnvSurface } from "../src/shared/env_surface.ts";
import { formatEnvSurfaceMd } from "../src/shared/env_surface_md.ts";
import { processLaunches } from "../src/server/process_launches.ts";
import { buildServiceInventory } from "../src/server/service_inventory.ts";

const ROOT = "test/fixtures/trust/config_demo";
let env, decls, bindings, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-bind-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  decls = readEnvDeclarations(ROOT);
  bindings = resolveBindings(env.files, decls);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("each frontend records a literal default: TypeScript, Python, bash", () => {
  const def = (file, name) => env.files[file].envReads.find((r) => r.name === name)?.default;
  assert.equal(def("server/http.ts", "HOST"), "0.0.0.0");
  assert.equal(def("server/http.ts", "PORT"), "3542");
  assert.equal(def("jobs/run.py", "PORT"), "8080");
  assert.equal(def("jobs/run.py", "DATABASE_URL"), undefined, "no default given");
  assert.equal(def("ops/probe.sh", "HOST"), "localhost");
});

test("a deploy step's heredoc into .env is that file's declaration, with its value", () => {
  const host = decls.find((d) => d.name === "HOST" && d.into);
  assert.deepEqual({ file: host.file, via: host.via, into: host.into, value: host.value }, { file: ".github/workflows/deploy.yml", via: "workflow-write", into: "server/.env", value: "127.0.0.1" });
  assert.equal(decls.find((d) => d.name === "API_TOKEN").value, undefined, "a secret is never kept");
  assert.equal(decls.find((d) => d.name === "RUNNER_CMD").value, "ffmpeg");
});

test("values keep only where, never who: credentials cut, secrets and tokens refused", () => {
  assert.equal(decls.find((d) => d.name === "DATABASE_URL").value, "postgres://…@db:5432/app");
  assert.equal(decls.find((d) => d.name === "SIGNING_KEY").value, undefined);
  assert.equal(keptValue("API_BASE", "https://api.example.com"), "https://api.example.com");
  assert.equal(keptValue("UPLOAD_ENDPOINT", "dGhpc2lzYWxvbmd0b2tlbmxvb2tpbmd2YWx1ZTEyMzQ1Ng"), undefined, "token-shaped");
  assert.equal(keptValue("HOST", "${{ vars.HOST }}"), undefined, "templated");
  assert.equal(keptValue("GREETING", "hello"), undefined, "not a where-key");
});

test("the code's default and the deploy disagree, and it is said", () => {
  const host = bindings.get("HOST");
  assert.deepEqual(host.distinct.sort(), ["0.0.0.0", "127.0.0.1", "localhost"]);
  assert.equal(host.disagree, true);
  assert.match(describeBinding(host), /`0\.0\.0\.0` \(the code's default, server\/http\.ts:6\).*`127\.0\.0\.1` \(written into server\/\.env, \.github\/workflows\/deploy\.yml:15\).*THEY DISAGREE/);
  assert.equal(bindings.get("PORT").disagree, true, "3542 in the code and the deploy, 8080 in compose and the job");
  const md = formatEnvSurfaceMd(buildEnvSurface(env, decls));
  assert.match(md, /## Values the code and the deploys give \(\d+ disagree\)/);
  assert.match(md, /\*\*`HOST`: .*THEY DISAGREE/);
});

test("an example file documents a value; it is not one a process gets", () => {
  const files = { "a.ts": { envReads: [{ name: "HOST", line: 1, default: "0.0.0.0" }] } };
  const b = resolveBindings(files, [{ name: "HOST", file: ".env.example", line: 1, via: "env-template", value: "localhost" }]).get("HOST");
  assert.equal(b.disagree, false);
  assert.deepEqual(b.distinct, ["0.0.0.0"]);
  assert.match(describeBinding(b), /`localhost` \(an example file, documents/);
});

test("a launch whose program only configuration names is resolved from it", () => {
  assert.deepEqual(envNamesIn('[os.environ["RUNNER_CMD"], "-i", path]'), ["RUNNER_CMD"]);
  const l = processLaunches(env, { bindings }).find((x) => x.file === "jobs/run.py");
  assert.equal(l.executable, "ffmpeg");
  assert.equal(l.from, "configured");
  assert.deepEqual(l.configured.names, ["RUNNER_CMD"]);
  assert.equal(processLaunches(env).find((x) => x.file === "jobs/run.py").executable, null, "without configuration it is unresolved");
  const inv = buildServiceInventory(env, env.stack ?? { tools: [] }, ROOT);
  assert.ok(inv.programs.some((p) => p.name === "ffmpeg"), JSON.stringify(inv.programs.map((p) => p.name)));
});
