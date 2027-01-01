// `import-only` with `symbols` (2026-11-03, M-BINDINGS, src/server/import_only.ts;
// a field review: two rules guarding a sign-in flow fired forever on files that
// imported OTHER names from the same package, so a person had to widen them,
// which weakened them). Fixture test/fixtures/trust/symbols_demo (its README
// says what each file is for). Run through checkStatedRules, the path `check`
// and the Rules panel share.
//
//   npm run test:import-symbols
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { checkStatedRules } from "../src/server/constraint_report.ts";
import { isConstraintCheck, describeCheck } from "../src/server/constraint_grammar.ts";
import { CHECK_MENU } from "../src/server/check_menu.ts";

const ROOT = "test/fixtures/trust/symbols_demo";
const env = buildPolyglotEnvelope(ROOT).envelope;
const rule = (check) => ({ id: "t1", kind: "invariant", text: "the sign-in credential flow stays one path", scope: { all: true }, source: "human", createdAt: "2026-11-03T00:00:00.000Z", check });
const run = (check) => checkStatedRules({ envelope: env, root: ROOT, constraints: [rule(check)] }).results[0];
const SIGNIN = ["app/signin.ts", "lib/credential.ts"];

test("the IR says which binding takes the whole module: require and a namespace", () => {
  const imp = (f) => env.files[f].nodes.find((n) => n.type === "import_from" && n.module === "@acme/util");
  assert.equal(imp("lib/loader.cjs").whole, true);
  assert.deepEqual(imp("lib/loader.cjs").names, ["util"]);
  assert.deepEqual(imp("lib/every.ts").names, ["* as util"]);
  assert.equal(imp("lib/provision.ts").whole, undefined);
});

test("without symbols the rule is about the package: every other importer is an offender", () => {
  const r = run({ rule: "import-only", tool: "@acme/util", files: SIGNIN });
  assert.equal(r.verdict, "violated");
  assert.deepEqual([...r.offenders].sort(), ["lib/every.ts", "lib/loader.cjs", "lib/provision.ts", "lib/shortcut.ts"]);
});

test("with symbols: the bypass is caught, a file importing another name is not held, a whole-module binding is never a pass", () => {
  const caught = run({ rule: "import-only", tool: "@acme/util", files: SIGNIN, symbols: ["requestCode", "checkCode"] });
  assert.equal(caught.verdict, "violated");
  assert.deepEqual(caught.offenders, ["lib/shortcut.ts"]);
  assert.match(caught.reason, /`requestCode`, `checkCode` from `@acme\/util` are imported outside .*lib\/shortcut\.ts:2/);
  // the bypass allowed: the two whole-module files may use the names
  const open = run({ rule: "import-only", tool: "@acme/util", files: [...SIGNIN, "lib/shortcut.ts"], symbols: ["requestCode", "checkCode"] });
  assert.equal(open.verdict, "unverifiable");
  assert.match(open.reason, /lib\/every\.ts, lib\/loader\.cjs bind the whole of `@acme\/util` \(a namespace, a default, a require\), so they may use requestCode, checkCode/);
  // and with those allowed too: a pass that names what it did not cover
  const pass = run({ rule: "import-only", tool: "@acme/util", files: [...SIGNIN, "lib/shortcut.ts", "lib/loader.cjs", "lib/every.ts"], symbols: ["requestCode", "checkCode"] });
  assert.equal(pass.verdict, "pass");
  assert.match(pass.reason, /are imported only in app\/signin\.ts, lib\/credential\.ts, lib\/shortcut\.ts; 1 other file\(s\) import other names from it, which the rule does not cover/);
});

test("the boundary and the menu: symbols validates, describes, and the shape shows every optional field", () => {
  assert.ok(isConstraintCheck({ rule: "import-only", tool: "@acme/util", files: SIGNIN, symbols: ["checkCode"] }));
  assert.ok(!isConstraintCheck({ rule: "import-only", tool: "@acme/util", files: SIGNIN, symbols: [] }));
  assert.ok(!isConstraintCheck({ rule: "import-only", tool: "@acme/util", files: SIGNIN, symbols: [""] }));
  assert.equal(describeCheck({ rule: "import-only", tool: "@acme/util", files: SIGNIN, symbols: ["checkCode"], runsIn: "browser" }),
    "`checkCode` from `@acme/util` imported in browser code only in app/signin.ts, lib/credential.ts");
  const shape = CHECK_MENU.find((m) => m.rule === "import-only").shape;
  for (const k of ["symbols", "runsIn", "allowTests", "scope"]) assert.ok(shape.includes(`"${k}?"`), k);
});
