// Every way a JavaScript file loads a package is an import of it (2026-11-29).
//
// A field project reported two `import-only` rules passing while one file, in
// scope and fully read, loaded both watched packages:
//
//   let a, B;
//   try {
//     ({ a } = await import("pkg-one"));
//     ({ B } = createRequire(import.meta.url)("pkg-two/js"));
//   } catch {}
//
// The builder made an import node only for `const … = require(…)` and
// `const … = await import(…)`. Names declared first and filled later, a
// require made by `createRequire`, and a load bound to no name were
// assignments or calls, so no import rule, stack fact or import graph saw them.
//
//   npm run test:jsts-load-forms
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFromSource } from "../scripts/frontends/jsts/builder.mjs";

const imports = async (src) => (await buildFromSource(src, "m", "ts")).ir.nodes.filter((n) => n.type === "import_from");
const one = async (src) => { const got = await imports(src); assert.equal(got.length, 1, `${src} -> ${JSON.stringify(got)}`); return got[0]; };

test("names declared first and filled later are an import (the reported file's two forms)", async () => {
  const src = [
    "export async function load() {",
    "  let a, b, B;",
    "  try {",
    "    ({",
    "      a,",
    "      b,",
    '    } = await import("@scope/pkg-one"));',
    '    const { createRequire } = await import("node:module");',
    '    ({ B } = createRequire(import.meta.url)("@scope/pkg-two/js"));',
    "  } catch (err) { throw err; }",
    "  return [a, b, B];",
    "}",
  ].join("\n");
  const got = await imports(src);
  const byModule = Object.fromEntries(got.map((n) => [n.module, n]));
  assert.deepEqual(byModule["@scope/pkg-one"]?.names, ["a", "b"]);
  assert.equal(byModule["@scope/pkg-one"].dynamic, true);
  assert.deepEqual(byModule["@scope/pkg-two/js"]?.names, ["B"]);
  assert.ok(byModule["node:module"], "the const form still reads");
  // inside the function, where it is written
  assert.ok(byModule["@scope/pkg-one"].id.includes("load.fn"), byModule["@scope/pkg-one"].id);
});

test("each bound form gives one import node with its names", async () => {
  assert.deepEqual((await one('let x; x = require("pkg");')).names, ["x"]);
  assert.equal((await one('let x; x = require("pkg");')).whole, true);
  assert.deepEqual((await one('let a; ({ a } = require("pkg"));')).names, ["a"]);
  assert.deepEqual((await one('let m; m = await import("pkg");')).names, ["m"]);
  assert.equal((await imports("import { createRequire as cr } from \"node:module\"; const { A } = cr(import.meta.url)(\"pkg\");")).filter((n) => n.module === "pkg").length, 0,
    "a renamed createRequire is not followed (a named limit)");
});

test("a require made by createRequire, under its own name or called in place", async () => {
  const src = 'import { createRequire } from "node:module";\nconst req = createRequire(import.meta.url);\nconst a = req("pkg-a");\nlet b; b = req("pkg-b");\nconst c = createRequire(import.meta.url)("pkg-c");\n';
  const mods = (await imports(src)).map((n) => n.module);
  for (const m of ["pkg-a", "pkg-b", "pkg-c"]) assert.ok(mods.includes(m), `${m} in ${mods}`);
});

test("a package loaded with no name bound is still an import, and the call stays", async () => {
  for (const src of [
    'require("pkg");',
    'await import("pkg");',
    'require("pkg").start();',
    'const d = (await import("pkg")).default;',
    'import("pkg").then((m) => m.run());',
    'use(require("pkg"));',
    'export const f = async () => { const { run } = await import("pkg"); run(); };',
  ]) {
    const got = (await imports(src)).filter((n) => n.module === "pkg");
    assert.ok(got.length >= 1, `no import node for: ${src}`);
  }
  const { ir } = await buildFromSource('require("pkg");', "m", "ts");
  assert.ok(ir.nodes.some((n) => n.type === "call" && n.funcName === "require"), "the call node is kept");
});

test("what is left alone: a relative import(), a computed name, a function merely called require-like", async () => {
  assert.equal((await imports('let m; m = await import("./local");')).length, 0, "a relative import() stays the linker's dynamic path");
  assert.equal((await imports("const m = await import(name);")).length, 0);
  assert.equal((await imports('const x = requireEnv("NAME");')).length, 0);
  assert.equal((await imports('load("pkg");')).length, 0);
});

// End to end, through checkStatedRules (the path `check`, the hooks and the
// Rules panel share). Fixture test/fixtures/trust/load_forms_demo.
const { buildPolyglotEnvelope } = await import("../scripts/regen_polyglot.mjs");
const { checkStatedRules } = await import("../src/server/constraint_report.ts");
const ROOT = "test/fixtures/trust/load_forms_demo";
const env = buildPolyglotEnvelope(ROOT).envelope;
const run = (check) => checkStatedRules({ envelope: env, root: ROOT, constraints: [{ id: "t1", kind: "invariant", text: "only lib may import the package", scope: { all: true }, source: "human", createdAt: "2026-11-29T00:00:00.000Z", check }] }).results[0];

test("import-only names the file that fills its names later, and the one that binds no name", () => {
  const util = run({ rule: "import-only", tool: "@acme/util", files: ["lib/"] });
  assert.equal(util.verdict, "violated", util.reason);
  assert.deepEqual([...util.offenders], ["tools/cli.mjs"]);
  const client = run({ rule: "import-only", tool: "@acme/client", files: ["lib/"] });
  assert.equal(client.verdict, "violated", client.reason);
  assert.deepEqual([...client.offenders].sort(), ["tools/cli.mjs", "tools/inline.mjs"]);
});

test("with symbols: the named binding is caught, and a whole-module load is never a pass", () => {
  const named = run({ rule: "import-only", tool: "@acme/util", files: ["lib/"], symbols: ["checkCode"] });
  assert.equal(named.verdict, "violated", named.reason);
  assert.deepEqual([...named.offenders], ["tools/cli.mjs"]);
  const whole = run({ rule: "import-only", tool: "@acme/client", files: ["lib/", "tools/cli.mjs"], symbols: ["Client"] });
  assert.notEqual(whole.verdict, "pass", whole.reason);
});

test("the correct tree passes, and the pass says what it still does not follow", () => {
  const ok = run({ rule: "import-only", tool: "@acme/util", files: ["lib/", "tools/cli.mjs"] });
  assert.equal(ok.verdict, "pass", ok.reason);
  assert.match(JSON.stringify(ok), /computed name/);
  assert.match(JSON.stringify(ok), /another name/);
});
