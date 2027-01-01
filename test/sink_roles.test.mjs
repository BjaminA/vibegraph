// What an argument does when it arrives (2026-10-23, src/shared/sink_roles.ts,
// from a field review: a tool handing a model-chosen URL to fetch, and
// markdown that loads every image it names, were invisible to the pass, which
// knew a shell, SQL text and eval). Pinned on test/fixtures/trust/sinks_demo:
// each new role found with its safe counterpart absent, cleaners per role, a
// fixed origin, a source written in the sink's own argument, the second-order
// note, and a ratified spec adding rows (a draft adds none).
//
//   npm run test:sink-roles
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { computeDataflow, formatDataflowMd } from "../src/server/dataflow.ts";
import { specRows, parseOpRoles } from "../src/server/software_roles.ts";
import { validateSpec, ratifiedSpecRows } from "../src/server/software_store.ts";
import { checkOffTarget } from "../src/server/software_draft.ts";

const ROOT = "test/fixtures/trust/sinks_demo";
let env, report, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-sinks-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  report = computeDataflow(env);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const at = (file, line) => report.findings.find((f) => f.sink.file === file && f.sink.line === line);

test("a model-chosen URL is requested; a checked one is to review; a fixed origin is not a finding", () => {
  assert.equal(at("tools/web.ts", 10).role, "egress-url");
  assert.equal(at("tools/web.ts", 10).severity, "high");
  assert.equal(at("tools/web.ts", 16).severity, "review", "an `if` on the URL before the fetch");
  assert.equal(at("cli/lookup.mjs", 8), undefined, "the host is written in the code: only the query is the caller's");
  assert.equal(report.findings.find((f) => f.sink.fn === "fetch_slug"), undefined, "the origin is a constant the caller cannot reach");
  assert.equal(report.findings.find((f) => f.sink.fn === "fetch_info")?.role, "egress-url", "the base itself is the caller's");
  assert.equal(at("py/app.py", 16).role, "egress-url");
});

test("paths, redirects and markup, each with its own cleaner", () => {
  assert.equal(at("web/files.ts", 12).role, "fs-path");
  assert.equal(report.findings.find((f) => f.sink.file === "web/files.ts" && f.kind === "path" && f.sink.line === 17), undefined, "basename cleans a path");
  assert.equal(at("web/files.ts", 18).role, "shell-command", "and does nothing for a shell");
  assert.equal(at("web/files.ts", 22).role, "redirect-location");
  assert.equal(at("py/app.py", 22).role, "fs-path");
  assert.equal(report.findings.find((f) => f.sink.file === "py/app.py" && f.sink.fn === "file_safe_route"), undefined, "secure_filename cleans a path");
  assert.equal(at("py/app.py", 35).role, "redirect-location", "a source written in the sink's own argument");
  assert.equal(at("py/app.py", 40).role, "render-markup");
});

test("a model's reply rendered as markdown loads its images, unless an img component is given", () => {
  const md = at("ui/Answer.tsx", 10);
  assert.equal(md.role, "render-markup");
  assert.equal(md.source.caller, "a language model (its reply)");
  assert.match(md.note, /renders every image the markdown names/);
  assert.equal(at("ui/Answer.tsx", 18), undefined, "components={{ img }}");
  assert.equal(at("ui/Answer.tsx", 24).role, "render-markup", "innerHTML");
});

test("a value also read from an API response says so; shared-scope callbacks are labelled together", () => {
  const f = at("cli/lookup.mjs", 11);
  assert.match(f.source.what, /process\.argv/);
  assert.deepEqual(f.secondOrder, { from: "body.items[0].number", line: 10 });
  assert.match(formatDataflowMd(report), /also read from `body\.items\[0\]\.number` \(line 10\): input that came back from a database or an API is not followed/);
  assert.match(at("web/files.ts", 22).source.what, /the 3 callbacks registered in web\/files\.ts by `app\.get\("\/raw\/:name"\)` \(line 11\)/);
  assert.equal(report.findings.length, 13, "9 in TypeScript, 4 in Python");
});

const spec = (status) => ({
  version: "1", tool: "acmequeue", role: "queue", definition: "A job queue.", definitionCite: null,
  identity: { packages: ["acme-queue"], calls: [] },
  operations: [
    { name: "Queue.subscribe", does: "subscribe", cite: null, callback: { arg: 1, caller: "whoever can publish to the queue", trust: "untrusted" } },
    { name: "Store.run", does: "write", cite: null, args: [{ arg: 0, role: "sql-text" }] },
  ],
  states: [], permissions: [], rules: [], sources: [], status,
});

test("a ratified spec's operations become caller and sink rows; a draft adds none", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-specrows-"));
  try {
    mkdirSync(join(tmp, "app"), { recursive: true });
    writeFileSync(join(tmp, "app", "worker.ts"), [
      'import { Queue, Store } from "acme-queue";',
      "const q = new Queue();",
      "const store = new Store();",
      'q.subscribe("jobs", (job) => {',
      '  store.run("DELETE FROM jobs WHERE id = " + job.id);',
      "});",
      "",
    ].join("\n"));
    const e = buildPolyglotEnvelope(tmp, { skipSystem: true }).envelope;
    assert.equal(computeDataflow(e).findings.length, 0, "no table knows this library");
    assert.equal(validateSpec(spec("ratified")), null);
    const r = computeDataflow({ ...e, rows: specRows([spec("ratified")]) });
    assert.equal(r.findings.length, 1);
    assert.equal(r.findings[0].role, "sql-text");
    assert.equal(r.findings[0].source.caller, "whoever can publish to the queue");
    assert.equal(computeDataflow({ ...e, rows: specRows([spec("draft")]) }).findings.length, 0, "a draft is used nowhere");
    mkdirSync(join(tmp, ".vibegraph", "software"), { recursive: true });
    writeFileSync(join(tmp, ".vibegraph", "software", "acmequeue.json"), JSON.stringify(spec("ratified")));
    assert.equal(ratifiedSpecRows(tmp).sinks.length, 2, "one row per language");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("a spec's role fields are validated; a check aimed at `*.query` is on target", () => {
  assert.match(validateSpec({ ...spec("ratified"), operations: [{ name: "x", does: "call", cite: null, args: [{ arg: 0, role: "teleport" }] }] }), /args: each needs arg/);
  assert.deepEqual(parseOpRoles({ args: [{ arg: 0, role: "sql-text" }, { arg: "x y", role: "eval" }], guards: ["auth", "nope"] }), { args: [{ arg: 0, role: "sql-text" }], guards: ["auth"] });
  assert.equal(checkOffTarget({ rule: "calls-through", target: "*.query", through: "{guard}" }, ["Client.query", "Pool.connect"], ["pg"]), null);
  assert.equal(checkOffTarget({ rule: "callers-only", target: "pool.query", files: ["{db}"] }, ["query(text, values)"], ["pg"]), null);
  assert.match(checkOffTarget({ rule: "callers-only", target: "*.exec", files: ["{db}"] }, ["Client.query"], ["pg"]), /not one of the tool's operations/);
});
