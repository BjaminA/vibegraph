// Ranking untrusted-input findings by who can really send the input
// (2026-10-28, from a field review whose 27 HIGH findings were mostly false:
// a schema-pinned tool input, a regex check before a loop, a `listen()` that
// is not a server, and operator scripts ranked above the browser-reachable
// one a page runs through two scripts). Fixture test/fixtures/trust/hops_demo,
// one file per shape (its README says which).
//
//   npm run test:trust-hops
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { computeDataflow } from "../src/server/dataflow.ts";
import { exposureReport } from "../src/server/exposure.ts";
import { nextRoutePath } from "../src/server/next_server.ts";
import { fromDataflow } from "../src/shared/findings.ts";

const ROOT = "test/fixtures/trust/hops_demo";
let env, report, exposure, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-hops-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  report = computeDataflow(env);
  exposure = exposureReport(env, { root: ROOT });
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const at = (file, line) => report.findings.find((f) => f.sink.file === file && f.sink.line === line);

test("an operator's input that a page runs, through two scripts, takes the page's caller", () => {
  const f = at("jobs/fetch_doc.sh", 5);
  assert.equal(f.severity, "high");
  assert.equal(f.source.trust, "operator", "on paper, whoever runs the script");
  assert.equal(f.upstream.caller, "a network client");
  assert.deepEqual(f.upstream.via, ["web/app/report/[name]/page.tsx:ReportPage", "jobs/export.sh:module", "jobs/fetch_doc.sh:module"]);
  const card = fromDataflow(report).find((x) => x.subject.file === "jobs/fetch_doc.sh");
  assert.match(card.title, /^a network client's input, through 2 hops, reaches/);
  assert.ok(card.evidence.some((e) => /^run from web\/app\/report\/\[name\]\/page\.tsx:ReportPage \(a network client\): .* → jobs\/export\.sh:module → /.test(e)));
});

test("a finding's entry points are the threads that walk its sink, in thread order", () => {
  // the plain scan of every thread per finding, which the pass replaced with one index (2026-12-29)
  const fnOf = (ir, id) => { const by = new Map(ir.nodes.map((n) => [n.id, n])); let n = by.get(by.get(id)?.parentId); while (n && n.type !== "function_def") n = by.get(n.parentId); return n?.id ?? "module"; };
  for (const f of report.findings) {
    const ids = [f.sink.nodeId, fnOf(env.files[f.sink.file], f.sink.nodeId)];
    const walk = env.threads.filter((t) => t.nodes.some((x) => x.file === f.sink.file && ids.includes(x.irNodeId))).map((t) => t.entryPointId);
    assert.deepEqual(f.entryPointIds, walk, `${f.sink.file}:${f.sink.line}`);
  }
  assert.ok(report.findings.some((f) => f.entryPointIds.length), "at least one is walked");
});

test("a module-level value reaches the functions of its own file only", () => {
  const py = (name) => ({ language: "python", edges: [], nodes: [
    ...(name ? [{ id: "module/import@0", type: "import", names: ["sys"], line: 1 }, { id: "module/assign@0", type: "assignment", name, preview: "sys.argv[1]", parentId: null, line: 2 }] : []),
    { id: "module/go.fn", type: "function_def", name: "go", params: [], line: 4 },
    { id: "module/go.fn/call@0", type: "call", funcName: "os.system", args: ["target"], parentId: "module/go.fn", line: 5 },
  ] });
  const r = computeDataflow({ files: { "a.py": py("target"), "b.py": py(null) } });
  assert.deepEqual(r.findings.map((f) => [f.sink.file, f.path]), [["a.py", ["<module>", "go"]]]);
});

test("an operator's input nothing less trusted runs is information, said as such", () => {
  const f = at("tools/smoke.sh", 5);
  assert.equal(f.severity, "info");
  assert.equal(f.upstream, undefined);
  const card = fromDataflow(report).find((x) => x.subject.file === "tools/smoke.sh");
  assert.ok(card.evidence.includes("only whoever runs the command reaches it: nothing less trusted runs its entry point"));
  assert.equal(report.findings.at(-1), f, "sorted after high and review");
});

test("a tool input its schema pins is guarded, to verify; an unpinned one is not", () => {
  const pinned = at("mcp/server.ts", 13);
  assert.equal(pinned.severity, "review");
  assert.equal(pinned.guard, 'the tool\'s input schema: number: z.string().regex(/^\\d{8}$/).describe("the filing number")');
  const en = at("mcp/server.ts", 19);
  assert.equal(en.severity, "review", "z.enum, in the older .tool(name, description, schema, handler) form");
  assert.match(en.guard, /region: z\.enum\(\["north", "south"\]\)/);
  assert.equal(at("mcp/server.ts", 28).severity, "high", "z.string() pins nothing");
  const call = env.files["mcp/server.ts"].nodes.find((n) => n.mcpTool === "convert" && n.type === "call");
  assert.equal(call.toolSchema, undefined);
});

test("a check on a value guards the loop variable built from it", () => {
  const f = at("web/app/api/files/route.ts", 17);
  assert.equal(f.severity, "review");
  assert.equal(f.guard, "!SAFE_NAME.test(name)");
});

test("a `listen` that is not a server's is not a listener", () => {
  assert.equal(exposure.listeners.find((l) => l.file === "web/lib/live.ts"), undefined);
});

test("a Next.js app is one server: its routes, who each checks, where `next start` binds", () => {
  assert.equal(nextRoutePath("api/tiles/[z]/"), "/api/tiles/:z");
  assert.equal(nextRoutePath("(shop)/api/[...rest]/"), "/api/*");
  const next = exposure.listeners.filter((l) => l.framework === "next");
  assert.equal(next.length, 1);
  const [app] = next;
  assert.deepEqual(app.routes.map((r) => [r.method, r.path, r.guarded, r.by ?? null]), [
    ["POST", "/api/admin", false, null],
    ["POST", "/api/ask", false, "rate limit only: rateLimit"],
    ["GET", "/api/files", true, "requireUser"],
    ["GET", "/api/tiles/:z", false, null],
  ]);
  assert.equal(app.exposure, "all-interfaces", "next start binds every interface unless -H says otherwise");
  assert.deepEqual(app.port.values.map((v) => [v.value, v.from]), [["4000", "web/package.json: `next start -p 4000`"]]);
  assert.deepEqual(app.reaches, ["fs", "http", "subprocess"]);
  const f = exposure.findings.find((x) => x.file === app.file);
  assert.equal(f.severity, "review", "some routes are guarded");
  assert.ok(f.why.includes("of its 4 routes, 1 check who is calling, 1 only rate-limit, 2 have neither (some are public on purpose: say which with a rule)"));
});
