// Does it call it? yes, no, or not known (2026-11-04, h003: the verdict
// contract, bench/hypotheses/h003-three-valued-queries.md). Four verbs read
// "the linker did not resolve it" as "it does not call it" and said violated.
// Each now says violated only where the edge is known absent.
//
//   npm run test:three-valued
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkConstraint } from "../src/server/constraint_grammar.ts";
import { checkLayer, checkAlwaysWith } from "../src/server/arch_checks.ts";
import { checkIntegrity } from "../src/server/integrity_checks.ts";
import { importGraph } from "../src/server/import_graph.ts";

// ── calls-through: every caller of notify also calls guard ──
const CALL = "app.py:module/route.fn/notify.call";
const facts = (over = {}) => ({
  definedNames: ["notify", "guard", "route", "helper"],
  definitions: [{ name: "notify", file: "lib.py" }, { name: "guard", file: "lib.py" }, { name: "route", file: "app.py" }, { name: "helper", file: "app.py" }],
  modules: { "app.py": "app", "lib.py": "lib" },
  importsByFile: {}, unresolved: [], externalCalls: [],
  ...over,
  references: [{ fromFile: "app.py", fromNodeId: "module/route.fn/notify.call", toFile: "lib.py", toName: "notify" }, ...(over.references ?? [])],
});
const through = { rule: "calls-through", target: "notify", through: "guard" };
const unlinked = (label) => ({ externalCalls: [{ file: "app.py", label, nodeId: `module/route.fn/${label.replace(/\W/g, "_")}.call` }] });

test("calls-through: a caller with no call that could be the guard is violated", () => {
  const r = checkConstraint(facts(), through);
  assert.equal(r.verdict, "violated", r.reason);
  assert.deepEqual(r.offenders, [CALL]);
});

test("calls-through: the three calibration false-positive shapes read unverifiable, not violated", () => {
  // a guard call the linker left unlinked (typer's get_callback inside a keyword
  // argument), one through a package re-export (typer.echo), one through a
  // namespace import (util.cleanRegex)
  for (const label of ["guard", "pkg.guard", "util.guard"]) {
    const r = checkConstraint(facts(unlinked(label)), through);
    assert.equal(r.verdict, "unverifiable", `${label}: ${r.reason}`);
    assert.match(r.reason, /unlinked call that could be it/);
  }
});

test("calls-through: a caller that calls only a wrapper of the guard is violated (the claim is the caller's own call)", () => {
  const r = checkConstraint(facts({ references: [
    { fromFile: "app.py", fromNodeId: "module/route.fn/helper.call", toFile: null, toName: "helper" },
    { fromFile: "app.py", fromNodeId: "module/helper.fn/guard.call", toFile: "lib.py", toName: "guard" },
  ] }), through);
  assert.equal(r.verdict, "violated", r.reason);
});

test("calls-through: a resolved call to the guard passes", () => {
  const r = checkConstraint(facts({ references: [{ fromFile: "app.py", fromNodeId: "module/route.fn/guard.call", toFile: "lib.py", toName: "guard" }] }), through);
  assert.equal(r.verdict, "pass", r.reason);
});

// ── layer ──
test("layer: an import spelled as the project's own that no file answers is not counted as outside", () => {
  const files = {
    "app/a.py": { modulePath: "app.a", nodes: [
      { id: "module/lib.missing.import", type: "import_from", module: "lib.missing", names: ["thing"], line: 1 },
      { id: "module/requests.import", type: "import", module: "requests", names: ["requests"], line: 2 },
    ] },
    "lib/b.py": { modulePath: "lib.b", nodes: [] },
  };
  const edges = importGraph(files);
  assert.equal(edges.find((e) => e.spec === "lib.missing")?.unresolved, true, "under the project's own top-level package: unresolved");
  assert.equal(edges.find((e) => e.spec === "requests")?.unresolved, undefined, "a third-party name: external");
  const layer = { rule: "layer", files: ["app/"], mayImport: ["lib/"] };
  const both = checkLayer({ importEdges: edges, parsedFiles: Object.keys(files) }, layer);
  assert.equal(both.verdict, "violated", "requests is known outside");
  assert.match(both.reason, /not counted: 1 import/);
  const onlyOurs = checkLayer({ importEdges: edges.filter((e) => e.spec !== "requests"), parsedFiles: Object.keys(files) }, layer);
  assert.equal(onlyOurs.verdict, "unverifiable", onlyOurs.reason);
});

// ── always-with: every path through save calls commit ──
const fn = (body) => ({ "a.py": { nodes: [{ id: "module/save.fn", type: "function_def", name: "save", line: 1 }, ...body] } });
const call = (id, label, line) => ({ id: `module/save.fn/${id}.call`, type: "call", funcName: label, line, parentId: "module/save.fn" });
const always = { rule: "always-with", target: "save", with: "commit" };

test("always-with: never calling it, with no call that could be it, is violated", () => {
  const r = checkAlwaysWith({ irFiles: fn([call("print", "print", 2)]), references: [], externalCalls: [] }, always);
  assert.equal(r.verdict, "violated", r.reason);
});

test("always-with: a call into a function that calls it, or an unlinked call naming it, is unknown", () => {
  const wrapper = checkAlwaysWith({
    irFiles: fn([call("helper", "helper", 2)]),
    references: [{ fromFile: "a.py", fromNodeId: "module/save.fn/helper.call", toFile: null, toName: "helper" }],
    externalCalls: [{ file: "a.py", label: "db.commit", nodeId: "module/helper.fn/db_commit.call" }],
  }, always);
  assert.equal(wrapper.verdict, "unverifiable", wrapper.reason);
  const alias = checkAlwaysWith({ irFiles: fn([call("conn_commit", "conn.commit", 2)]), references: [], externalCalls: [] }, always);
  assert.equal(alias.verdict, "pass", "conn.commit is spelled as commit (calleeIs), as before");
  const other = checkAlwaysWith({ irFiles: fn([call("tx_commit_all", "tx.commit_all", 2)]), references: [], externalCalls: [] }, always);
  assert.equal(other.verdict, "violated", "a different name is known not to be it");
});

// ── precedes: every write under data/ comes after archive ──
const write = { id: "module/w.fn/p_write_text.call", type: "call", funcName: "p.write_text", effectKind: "fs", effectOp: "write", fsPath: "<cwd>/data/x.json", line: 5, parentId: "module/w.fn" };
const wfn = (before) => ({ irFiles: { "a.py": { nodes: [{ id: "module/w.fn", type: "function_def", name: "w", line: 1 }, ...before, write] } },
  execGraph: { entryPoints: [{ id: "a.py:w" }] }, references: [], externalCalls: [] });
const pre = (id, label) => ({ id: `module/w.fn/${id}.call`, type: "call", funcName: label, line: 3, parentId: "module/w.fn" });
const precedes = { rule: "precedes", before: "archive", writes: "data/**" };

test("precedes: violated only where no call before the write could be it", () => {
  assert.equal(checkIntegrity(wfn([pre("log", "log")]), precedes).verdict, "violated");
  assert.equal(checkIntegrity(wfn([pre("store_archive", "store.archive")]), precedes).verdict, "pass", "spelled (calleeIs): as before");
  const r = checkIntegrity(wfn([pre("snapshot", "snapshot")]), precedes);
  assert.equal(r.verdict, "violated", "unlinked, and its label does not name it: known not to be it");
  const viaWrapper = { ...wfn([pre("snapshot", "snapshot")]), references: [
    { fromFile: "a.py", fromNodeId: "module/w.fn/snapshot.call", toFile: null, toName: "snapshot" },
    { fromFile: "a.py", fromNodeId: "module/snapshot.fn/archive.call", toFile: null, toName: "archive" },
  ] };
  const u = checkIntegrity(viaWrapper, precedes);
  assert.equal(u.verdict, "unverifiable", u.reason);
  assert.match(u.reason, /a call before them may be it/);
});
