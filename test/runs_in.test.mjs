// Where code runs (2026-10-28, src/server/runs_in.ts, from a field review: a
// Next.js app's "use client" files were recorded nowhere, so its browser calls
// were drawn as the server's and "no gRPC client in browser code" could not be
// checked). Fixture test/fixtures/trust/runs_in_demo (its README says what each
// file is for).
//
//   npm run test:runs-in
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { checkConstraint, isConstraintCheck } from "../src/server/constraint_grammar.ts";
import { placementWhy, threadRunsIn } from "../src/server/runs_in.ts";
import { runsInForProject } from "../src/server/runs_in_project.ts";
import { runsInFindings } from "../src/server/runs_in_findings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { runRunsIn } from "../scripts/cli/runs_in.mjs";

const ROOT = "test/fixtures/trust/runs_in_demo";
let env, stack, r, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-runs-in-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  stack = buildStackIndex(env, ROOT);
  r = runsInForProject(ROOT, env);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const where = (f) => r.byFile[f]?.where ?? null;

test("the parser records the directive and the imports that run nothing", () => {
  assert.equal(env.files["web/components/Dashboard.tsx"].directive, "use client");
  assert.equal(env.files["web/app/actions.ts"].directive, "use server");
  assert.equal(env.files["web/lib/format.ts"].directive, undefined, "no directive, no field");
  const imp = (f, m) => env.files[f].nodes.find((n) => n.type === "import_from" && n.module === m);
  assert.equal(imp("web/components/Dashboard.tsx", "../lib/types").typeOnly, true, "import type { … }");
  assert.equal(imp("web/components/Dashboard.tsx", "../lib/rpc").typeOnly, undefined);
});

test("each file in the browser, on the server, or both, with why", () => {
  assert.equal(where("web/components/Dashboard.tsx"), "browser");
  assert.equal(where("web/lib/rpc.ts"), "browser", "imported by a client component");
  assert.equal(where("web/lib/format.ts"), "both", "imported by both halves");
  assert.equal(where("web/app/page.tsx"), "server", "a server component by convention");
  assert.equal(where("web/app/api/orders/route.ts"), "server");
  assert.equal(where("web/app/actions.ts"), "server", "\"use server\": a browser call to it crosses to the server");
  assert.equal(where("web/lib/db.ts"), "server");
  assert.equal(where("scripts/seed.py"), "server");
  assert.equal(where("worker/src/sync.ts"), "server", "nothing imports it; its package has no browser framework");
  assert.equal(placementWhy(r, "worker/src/sync.ts", "server"), "its package (worker/package.json) depends on no browser framework, so it runs under Node");
  assert.deepEqual(r.unplaced, ["web/lib/orphan.ts", "web/lib/types.ts"], "nothing imports one; only types reach the other");
  assert.equal(placementWhy(r, "web/lib/rpc.ts", "browser"), "imported by `web/components/Dashboard.tsx`, which says \"use client\"");
  const t = (id) => threadRunsIn(env.threads.find((x) => x.entryPointId === id), r.byFile);
  assert.equal(t("web/app/page.tsx:OrdersPage"), "both");
  assert.equal(t("web/app/api/orders/route.ts:GET"), "server");
});

test("what it makes checkable with no rule: server-only from the browser, server variables there, a public secret", () => {
  const f = runsInFindings(env.files, r).map((x) => `${x.kind} ${x.file}${x.line ? `:${x.line}` : ""}`);
  assert.deepEqual(f, ["public-secret web/lib/config.ts:3", "env-in-browser web/lib/rpc.ts:7", "server-only-in-browser web/lib/secrets.ts"]);
  assert.deepEqual(r.serverOnlyInBrowser[0].chain, ["web/components/Leaky.tsx", "web/lib/secrets.ts"]);
  assert.equal(where("web/lib/secrets.ts"), "server", "never placed in the browser it should not reach");
});

test("import-only scoped to browser code: violated, passed, and unverifiable when nothing places the importer", () => {
  const facts = buildQualityFacts({ envelope: env, root: ROOT, commit: "test", stack });
  const grpc = checkConstraint(facts, { rule: "import-only", tool: "@grpc/grpc-js", files: [], runsIn: "browser" });
  assert.equal(grpc.verdict, "violated");
  // 2026-10-29: the reason names the import's line (the offender stays the file)
  assert.match(grpc.reason, /imported in code that runs in the browser outside \(nowhere\): web\/lib\/rpc\.ts:\d+\.$/, "the worker imports it too, on the server");
  const pg = checkConstraint(facts, { rule: "import-only", tool: "pg", files: [], runsIn: "browser" });
  assert.equal(pg.verdict, "pass");
  assert.match(pg.reason, /no file that runs in the browser imports `pg` \(it is imported in web\/lib\/db\.ts\)/);
  assert.equal(checkConstraint(facts, { rule: "import-only", tool: "dayjs", files: [], runsIn: "browser" }).verdict, "unverifiable");
  assert.equal(checkConstraint({ ...facts, runsIn: undefined }, { rule: "import-only", tool: "pg", files: [], runsIn: "browser" }).verdict, "unverifiable", "no placement, no verdict");
  assert.equal(isConstraintCheck({ rule: "import-only", tool: "pg", files: [], runsIn: "browser" }), true);
  assert.equal(isConstraintCheck({ rule: "import-only", tool: "pg", files: [], runsIn: "edge" }), false);
});

test("the map draws the browser half: its calls leave from it", () => {
  const m = archModelForEnvelope(env, stack, buildCrossingIndex(env), resolve(ROOT), undefined, { applyStore: false });
  const half = m.nodes.find((n) => n.id === "cluster:web:web:browser");
  assert.equal(half.runsIn, "browser");
  assert.equal(half.label, "Next.js app · web · browser");
  assert.equal(m.nodes.find((n) => n.id === "cluster:web:web").runsIn, "server");
  const from = (to) => m.edges.filter((e) => e.to === to).map((e) => e.from);
  assert.deepEqual(from("tool:@grpc/grpc-js"), ["cluster:web:web:browser"]);
  assert.deepEqual(from("tool:pg"), ["cluster:web:web"]);
});

test("the command says it", () => {
  const out = runRunsIn([ROOT]).text;
  assert.match(out, /4 file\(s\) run in the browser, 7 on the server, 1 in both; 2 JS\/TS file\(s\) nothing places\./);
  assert.match(out, /- `web\/lib\/format\.ts`: browser: imported by `web\/components\/Dashboard\.tsx`, which says "use client"; server: /);
  const json = JSON.parse(runRunsIn([ROOT, "--json"]).text);
  assert.equal(json.threads["web/app/page.tsx:OrdersPage"], "both");
  assert.equal(json.findings.length, 3);
});
