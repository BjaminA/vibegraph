// Gates recognised by what they do, and servers named as the map names them
// (2026-10-29, src/server/gate_behaviour.ts, process_identity.ts, from a field
// review: eight routes called the project's own gate and were counted
// unguarded because its name is in no table; and `exposure` called a Next.js
// app after its first route file while the architecture called it by its
// package). Fixture test/fixtures/trust/gates_demo (its README says what each
// file is for).
//
//   npm run test:behaviour-gates
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { exposureReport, formatExposureMd } from "../src/server/exposure.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { fromExposure } from "../src/shared/findings.ts";

const ROOT = "test/fixtures/trust/gates_demo";
let env, report, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-gates-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  report = exposureReport(env, { root: ROOT });
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const next = () => report.listeners.find((l) => l.framework === "next");
const route = (l, method, path) => l.routes.find((r) => r.method === method && r.path === path);

test("a gate whose answer the handler returns when it fails, and whose definition refuses, guards the route", () => {
  const r = route(next(), "POST", "/api/op");
  assert.equal(r.guarded, true);
  assert.match(r.by, /^identifyCaller \(by what it does: the handler returns its answer when it fails, and its definition refuses callers; defined at web\/lib\/caller\.ts:\d+\)$/);
});

test("through a function in the same file, and a definition that forwards a guard the name table knows", () => {
  const post = route(next(), "POST", "/api/chat");
  assert.equal(post.guarded, true);
  assert.match(post.by, /^gateMessage \(by what it does: .*; through gated\(\), a function in the same file; defined at web\/lib\/gate\.ts:\d+\)$/);
  const del = route(next(), "DELETE", "/api/chat");
  assert.equal(del.guarded, true, "refuses with a literal 403 when isAdmin(…) fails");
  assert.match(del.by, /^isAdmin \(by what it does: the handler refuses with 401\/403 when it fails\)$/);
});

test("not a gate: a check after the work it should guard, and a 404 that refuses nobody", () => {
  assert.equal(route(next(), "POST", "/api/late").guarded, false, "the subprocess runs before the check");
  assert.equal(route(next(), "GET", "/api/lookup").guarded, false, "a missing row is not a refusal of the caller");
});

test("Express and Flask routes: the same recognition", () => {
  const api = report.listeners.find((l) => l.file === "api/server.ts");
  assert.deepEqual(api.routes.map((r) => [r.path, r.guarded]), [["/flush", true], ["/health", false]]);
  assert.match(api.routes[0].by, /^checkAccess \(by what it does: the handler refuses with 401\/403 when it fails\)$/);
  const py = report.listeners.find((l) => l.file === "py/app.py");
  assert.deepEqual(py.routes.map((r) => [r.path, r.guarded]), [["/purge", true], ["/report", false]]);
});

test("a server is named as the architecture names its box, and the report and the finding say so", () => {
  const l = next();
  assert.deepEqual(l.process, { id: "cluster:web:web", label: "Next.js app · web", source: "derived" });
  const md = formatExposureMd(report);
  assert.match(md, /\| Next\.js app · web, first route read at `web\/app\/api\/[a-z]+\/route\.ts:\d+` \(next\) \|/);
  const f = fromExposure(report, env.threads ?? []).find((x) => x.subject.file === l.file);
  assert.match(f.title, /^Next\.js app · web \(the next server\) is exposed beyond loopback/);
  // a name a person stated for the box wins, as on the map
  const named = exposureReport(env, { root: ROOT, names: { "cluster:web:web": "Storefront" } });
  assert.deepEqual(named.listeners.find((x) => x.framework === "next").process, { id: "cluster:web:web", label: "Storefront", source: "stated" });
});

test("parity: every server's identity is a box the architecture draws, with the same label", () => {
  const stack = buildStackIndex(env, ROOT);
  const model = archModelForEnvelope(env, stack, buildCrossingIndex(env), ROOT, undefined, { applyStore: false });
  for (const l of report.listeners) {
    assert.ok(l.process, `${l.file} has an identity`);
    const box = model.nodes.find((n) => n.id === l.process.id);
    assert.ok(box, `${l.process.id} is a box on the map`);
    assert.equal(box.label, l.process.label, `${l.file}: the map and exposure name it alike`);
  }
});
