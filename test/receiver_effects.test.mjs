// File effects decided by the receiver's type (2026-10-29, scripts/
// receiver_types.py, from a field review: a generator writing its output
// folder through `path.write_text(...)` read "effects: none", because a call
// on a local name holding a Path is not a spelling the string match knows).
// Fixture test/fixtures/effects/receiver_demo/tools/gen.py.
//
//   npm run test:receiver-effects
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const FILE = "test/fixtures/effects/receiver_demo/tools/gen.py";
let ir;
before(() => {
  // the repo's own libcst, as the other parser tests run it
  ir = JSON.parse(execFileSync(process.env.VG_PYTHON ?? "python3", ["scripts/parse_cst.py", FILE], { encoding: "utf8", env: { ...process.env, PYTHONPATH: ".pydeps" } }));
});
const at = (id) => ir.nodes.find((n) => n.id === id);
const effects = () => ir.nodes.filter((n) => n.effectKind === "fs").map((n) => [n.funcName ?? n.callTarget, n.effectOp, n.fsPath ?? null]);

test("a method on a Path is a file effect with its operation and the path it reaches", () => {
  const e = effects();
  assert.deepEqual(e.find((x) => x[0] === "target.write_text"), ["target.write_text", "write", "<file>/../../dist/{name}.json"]);
  assert.deepEqual(e.find((x) => x[0] === "index.open"), ["index.open", "write", "<file>/../../dist/index.json"], "open(\"w\"), read from the with item's preview");
  assert.deepEqual(e.find((x) => x[0] === "old.unlink"), ["old.unlink", "delete", "<file>/../../dist/{old}"], "a for target over a Path's glob is a Path");
  assert.deepEqual(e.find((x) => x[0] === "DIST.glob"), ["DIST.glob", "read", "<file>/../../dist"]);
  assert.deepEqual(e.find((x) => x[0] === "out.mkdir"), ["out.mkdir", "write", null], "a parameter annotated Path: a Path whose value is not known");
  assert.deepEqual(e.find((x) => x[0] === "OUT.mkdir"), ["OUT.mkdir", "write", "<file>/../../out"], ".parents[1] is two folders up");
});

test("an unannotated parameter is a Path only when every call in the file passes one", () => {
  assert.equal(at("module/write_json.fn/path_write_text.call").effectOp, "write");
  assert.equal(at("module/mixed.fn/p_write_text.call").effectKind, undefined, "one caller passes a string");
  assert.equal(at("module/name_only.fn/return@0").effectKind, undefined, "no caller: not known");
});

test("a function of the file returns a Path when every return gives one", () => {
  assert.equal(at("module/prepare.fn/d_mkdir.call").effectOp, "write", "both arms of `a if c else b` are Paths");
  assert.equal(at("module/use_maybe.fn/m_mkdir.call").effectKind, undefined, "one return is None");
});

test("self.<attr> a class only ever binds to a Path, and a parenthesised Path expression", () => {
  assert.deepEqual(effects().find((x) => x[0] === "?.mkdir"), ["?.mkdir", "write", "{where}/_kept"], "the parser keeps the receiver's text");
  assert.deepEqual(effects().find((x) => x[0] === "old.unlink" && x[2]?.includes("tmp")), ["old.unlink", "delete", "{where}/tmp/{old}"], "a for over sorted(... .glob())");
  assert.equal(at("module/Repo.class/write.fn/return@0").effectOp, "write");
  assert.equal(at("module/Repo.class/write.fn/self_name_upper.call").effectKind, undefined, "self.name is a string");
  assert.equal(at("module/Repo.class/report.fn/?_write_text.call").effectOp, "write", "a method returning a Path, over two lines");
});

test("what the string match already stamped gets its operation; a dump into a file writes", () => {
  const e = effects();
  assert.deepEqual(e.find((x) => x[0] === "shutil.copy").slice(0, 2), ["shutil.copy", "write"]);
  assert.deepEqual(e.find((x) => x[0] === "os.remove").slice(0, 2), ["os.remove", "delete"]);
  assert.deepEqual(e.find((x) => x[0] === "json.dump").slice(0, 2), ["json.dump", "write"]);
});

test("a read through a Path inside a comprehension is a read", () => {
  assert.ok(effects().some((x) => x[0] === "p.read_text" && x[1] === "read"));
});
