// A test that runs VibeGraph's command line says who it acts as (2026-12-31).
//
// WHY. An agent session marks every command it runs (AGENT_MARKS in
// test/helpers/person.mjs), and the command line reads those marks: a person's
// step is refused, and a model call may be left to the session. A test that
// hands the marks on, or clears only some of them, passes in a terminal and
// fails in a session. That happened in two separate tasks, so this checks it.
//
// WHAT. Every test/**/*.test.mjs and *.spec.ts outside test/fixtures that uses
// the command line (names scripts/cli/ or its parts in a string, runs a built
// dist/cli.mjs, or calls spawnClassifier). In those files it reports:
//   (a) an environment built from process.env that does not say who it acts as;
//   (b) a mark cleared by hand instead of through the helper.
// An empty mark in data handed to an `assert` call is not (b): that is a case
// about the marks, not an environment for a child process.
//
// WHAT IT CANNOT SEE. It reads the test's text (its syntax tree), not where a
// value goes at run time. So it misses: a child started with no `env` at all,
// which inherits everything; process.env under another name, or copied by
// something other than a spread or Object.assign; an environment built in a
// helper file; a command line reached through a server the test starts; and
// whether a file that acts as a person at the top sets a mark again later. A
// pass is not proof that a test is free of the marks.
//
//   npm run test:agent-marks
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { AGENT_MARKS } from "./helpers/person.mjs";

const TESTS = dirname(fileURLToPath(import.meta.url));
const MARKS = new Set(AGENT_MARKS);
const HELPER = /(^|\/)helpers\/person\.mjs$/;

const REMEDY = `Say who the test acts as, with test/helpers/person.mjs:
  the whole file acts as a person   import { actAsPerson } from "./helpers/person.mjs"; and, after the imports, actAsPerson();
  one child acts as a person        env: personEnv({ EXTRA: "1" })
  one child acts as an agent        env: { ...process.env, CLAUDECODE: "1" }
Never delete or blank a mark by hand: a list written out here misses the next mark the helper learns.`;

const isText = (n) => ts.isStringLiteralLike(n);
const isProcessEnv = (n) => ts.isPropertyAccessExpression(n) && n.name.text === "env" && ts.isIdentifier(n.expression) && n.expression.text === "process";
const nameOf = (n) => (n && (ts.isIdentifier(n) || isText(n)) ? n.text : null);
const isCallTo = (n, name) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === name;
/** "", undefined, null, or "0": a mark set to this says "no agent". */
const isBlank = (n) => (isText(n) && /^0?$/.test(n.text)) || n.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(n) && n.text === "undefined");
const unwrapUp = (n) => { while (ts.isParenthesizedExpression(n.parent) || ts.isAsExpression(n.parent)) n = n.parent; return n; };

function each(node, visit) {
  visit(node);
  ts.forEachChild(node, (c) => each(c, visit));
}
function closest(node, is) {
  let n = node.parent;
  while (n && !is(n)) n = n.parent;
  return n ?? null;
}

function usesCommandLine(tree) {
  let yes = false;
  each(tree, (n) => {
    if (isCallTo(n, "spawnClassifier")) yes = true;
    if (isText(n) && /scripts\/cli\/|(^|\/)dist\/cli\.mjs$/.test(n.text)) yes = true;
    // join(ROOT, "scripts", "cli", "main.mjs"), join(pkg, "dist", "cli.mjs")
    if (ts.isCallExpression(n) && /(^|\/)(scripts\/cli|dist\/cli\.mjs)(\/|$)/.test(n.arguments.map((a) => (isText(a) ? a.text : "?")).join("/"))) yes = true;
  });
  return yes;
}

/** The offences in one test's text: [{ line, what }]. */
function offences(text, file = "a.test.mjs") {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  if (!usesCommandLine(tree)) return [];
  const found = new Map();
  const report = (n, what) => {
    const line = tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1;
    found.set(`${line} ${what}`, { line, what });
  };

  // the helper's own functions, by the name they were imported under; a local
  // function that happens to be called personEnv is not the helper
  const fromHelper = new Map();
  for (const s of tree.statements) {
    if (!ts.isImportDeclaration(s) || !HELPER.test(s.moduleSpecifier.text)) continue;
    const names = s.importClause?.namedBindings;
    if (names && ts.isNamedImports(names)) for (const e of names.elements) fromHelper.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  const helperCall = (n, ...names) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && names.includes(fromHelper.get(n.expression.text));
  const fileActsAsPerson = tree.statements.some((s) => ts.isExpressionStatement(s) && helperCall(s.expression, "actAsPerson") && s.expression.arguments.length === 0);

  const marksIn = (obj) => obj.properties.filter((p) => ts.isPropertyAssignment(p) && MARKS.has(nameOf(p.name)));
  const spreadsEnv = (obj) => obj.properties.some((p) => ts.isSpreadAssignment(p) && isProcessEnv(p.expression));
  /** Does this environment object say who it acts as? */
  const says = (value) => {
    if (fileActsAsPerson) return true;
    if (ts.isObjectLiteralExpression(value) && marksIn(value).some((p) => !isBlank(p.initializer))) return true; // an agent, on purpose
    const top = unwrapUp(value);
    if (helperCall(top.parent, "actAsPerson", "personEnv") && top.parent.arguments.includes(top)) return true;
    // const env = { ...process.env }; ... actAsPerson(env)
    if (!ts.isVariableDeclaration(top.parent) || !ts.isIdentifier(top.parent.name)) return false;
    const name = top.parent.name.text;
    let cleared = false;
    each(closest(top, (n) => ts.isBlock(n) || ts.isSourceFile(n)), (n) => {
      if (helperCall(n, "actAsPerson") && nameOf(n.arguments[0]) === name) cleared = true;
    });
    return cleared;
  };

  const listOf = (e) => {
    if (ts.isArrayLiteralExpression(e)) return e;
    let list = null;
    if (ts.isIdentifier(e)) each(tree, (n) => { if (ts.isVariableDeclaration(n) && nameOf(n.name) === e.text && n.initializer && ts.isArrayLiteralExpression(n.initializer)) list = n.initializer; });
    return list;
  };
  /** The array whose items `key` runs over: for (const key of LIST), LIST.forEach((key) => ...). */
  const runsOver = (key) => {
    const loop = closest(key, (n) => (ts.isForOfStatement(n) && ts.isVariableDeclarationList(n.initializer) && nameOf(n.initializer.declarations[0].name) === key.text)
      || (ts.isFunctionLike(n) && nameOf(n.parameters[0]?.name) === key.text));
    if (!loop) return null;
    if (ts.isForOfStatement(loop)) return listOf(loop.expression);
    return ts.isCallExpression(loop.parent) && ts.isPropertyAccessExpression(loop.parent.expression) ? listOf(loop.parent.expression.expression) : null;
  };
  const inAssertion = (n) => !!closest(n, (p) => ts.isCallExpression(p) && /^assert\b/.test(p.expression.getText(tree)));
  const markOf = (n) => (ts.isPropertyAccessExpression(n) ? nameOf(n.name) : ts.isElementAccessExpression(n) ? nameOf(n.argumentExpression) : null);

  each(tree, (n) => {
    if (ts.isObjectLiteralExpression(n)) {
      if (spreadsEnv(n) && !says(n)) report(n.properties.find((p) => ts.isSpreadAssignment(p) && isProcessEnv(p.expression)), "(a) an environment built from ...process.env does not say who it acts as");
      const blank = marksIn(n).filter((p) => isBlank(p.initializer));
      if (blank.length && (spreadsEnv(n) || !inAssertion(n))) report(blank[0], `(b) ${nameOf(blank[0].name)} is blanked by hand`);
    }
    if (ts.isPropertyAssignment(n) && nameOf(n.name) === "env" && isProcessEnv(n.initializer) && !fileActsAsPerson) report(n, "(a) env: process.env does not say who it acts as");
    if (ts.isCallExpression(n) && n.expression.getText(tree) === "Object.assign" && n.arguments.some(isProcessEnv) && !isProcessEnv(n.arguments[0]) && !says(n)) report(n, "(a) an environment copied from process.env does not say who it acts as");
    if (ts.isDeleteExpression(n)) {
      if (MARKS.has(markOf(n.expression))) report(n, `(b) ${markOf(n.expression)} is deleted by hand`);
      const key = ts.isElementAccessExpression(n.expression) ? n.expression.argumentExpression : null;
      const list = key && ts.isIdentifier(key) ? runsOver(key) : null;
      const mark = list?.elements.find((e) => MARKS.has(nameOf(e)));
      if (mark) report(mark, `(b) ${nameOf(mark)} is in a hand-written list of names to delete`);
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && MARKS.has(markOf(n.left)) && isBlank(n.right)) report(n, `(b) ${markOf(n.left)} is blanked by hand`);
    // const { CLAUDECODE, ...env } = process.env
    if (ts.isObjectBindingPattern(n) && n.elements.some((e) => e.dotDotDotToken)) {
      const mark = n.elements.find((e) => MARKS.has(nameOf(e.propertyName ?? e.name)));
      if (mark) report(mark, `(b) ${nameOf(mark.propertyName ?? mark.name)} is left out by hand`);
    }
  });
  return [...found.values()].sort((a, b) => a.line - b.line);
}

function testFiles(dir = TESTS) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return p === join(TESTS, "fixtures") || e.name === "node_modules" ? [] : testFiles(p);
    return /\.test\.mjs$|\.spec\.ts$/.test(e.name) ? [p] : [];
  }).sort();
}

// ---- the check on made-up tests: what it refuses, what it accepts ----

const CLI = 'const CLI = "scripts/cli/main.mjs";\n';
const HELP = 'import { actAsPerson, personEnv } from "./helpers/person.mjs";\n';
const kinds = (text) => offences(text).map((o) => o.what.slice(0, 3));

test("refuses the two mistakes that made reviews fail", () => {
  // gui-design.spec.ts, before it was put right: one mark blanked, the rest handed on
  const blanked = offences(`${CLI}execFileSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf-8", env: { ...process.env, CLAUDECODE: "", VG_PERSON_NO_TTY: "1" } })`);
  assert.deepEqual(blanked.map((o) => [o.line, o.what.slice(0, 3)]), [[2, "(a)"], [2, "(b)"]]);
  // model_failure.test.mjs, before it was put right: every mark handed on
  const handedOn = offences('spawnClassifier({ prompt: "hi", cwd: process.cwd(), env: { ...process.env, VG_CLAUDE_BIN: "node test/fixtures/claude/expired_claude.mjs" } })');
  assert.deepEqual(handedOn.map((o) => [o.line, o.what.slice(0, 3)]), [[1, "(a)"]]);
});

test("refuses the other ways to hand a mark on or clear it by hand", () => {
  assert.deepEqual(kinds(`${CLI}spawnSync(CLI, [], { env: process.env });`), ["(a)"]);
  assert.deepEqual(kinds(`${CLI}const env = Object.assign({}, process.env, { A: "1" });`), ["(a)"]);
  assert.deepEqual(kinds('const CLI = join(ROOT, "scripts", "cli", "main.mjs");\nconst env = { ...process.env };'), ["(a)"], "the path in parts");
  assert.deepEqual(kinds('const cli = join(pkg, "dist", "cli.mjs");\nconst env = { ...process.env };'), ["(a)"], "the built command line");
  assert.deepEqual(kinds(`${HELP}${CLI}actAsPerson();\nconst env = { ...process.env };\ndelete env.CLAUDECODE;`), ["(b)"], "even where the file acts as a person");
  assert.deepEqual(kinds(`${HELP}${CLI}const env = personEnv();\nfor (const k of ["NODE_TEST_CONTEXT", "CLAUDECODE"]) delete env[k];`), ["(b)"]);
  assert.deepEqual(kinds(`${CLI}const NAMES = ["CODEX_CI"];\nNAMES.forEach((k) => { delete env[k]; });`), ["(b)"]);
  assert.deepEqual(kinds(`${CLI}env.CLAUDE_CODE_ENTRYPOINT = undefined;`), ["(b)"]);
  assert.deepEqual(kinds(`${CLI}const { CLAUDECODE, ...env } = process.env;`), ["(b)"]);
  assert.deepEqual(kinds(`${HELP}${CLI}before(() => { actAsPerson(); });\nconst env = { ...process.env };`), ["(a)"], "a call in a hook does not cover what is built before it");
  assert.deepEqual(kinds(`${CLI}const personEnv = (e) => e;\nrun(personEnv({ ...process.env }));`), ["(a)"], "a local function of the same name is not the helper");
});

test("accepts a test that says who it acts as", () => {
  assert.deepEqual(kinds(`${HELP}${CLI}execFileSync(process.execPath, [CLI], { env: personEnv({ VG_PERSON_NO_TTY: "1" }) });`), []);
  assert.deepEqual(kinds(`${HELP}${CLI}actAsPerson();\nspawnSync(CLI, [], { env: { ...process.env, A: "1" } });`), []);
  assert.deepEqual(kinds(`${HELP}${CLI}const env = actAsPerson({ ...process.env });`), []);
  assert.deepEqual(kinds(`${HELP}${CLI}const env = () => { const e = { ...process.env }; return actAsPerson(e); };`), []);
  assert.deepEqual(kinds(`${CLI}spawnSync(CLI, [], { env: { ...process.env, CLAUDECODE: "1" } });`), [], "an agent, said outright");
});

test("leaves alone data about the marks, other clean-up, and tests that never run the command line", () => {
  assert.deepEqual(kinds(`${CLI}assert.deepEqual(c.decideEnv, { VG_DECISION_VIA: "pane", CLAUDECODE: "", CLAUDE_CODE_ENTRYPOINT: "" });`), []);
  assert.deepEqual(kinds(`${CLI}assert.equal(inAgentSession({ CLAUDECODE: "" }), false);\nassert.ok(["CLAUDECODE"].includes(x));`), []);
  assert.deepEqual(kinds(`${CLI}// delete env.CLAUDECODE, { ...process.env }\nconst s = "unset CLAUDECODE; delete env.CLAUDECODE";`), []);
  assert.deepEqual(kinds(`${CLI}delete env.VG_PYTHON;\nfor (const k of ["NODE_TEST_CONTEXT"]) delete env[k];`), []);
  assert.deepEqual(kinds('spawn("python3", [], { env: { ...process.env } });'), []);
});

// ---- the check on this repository ----

test("every test that runs the command line says who it acts as", () => {
  const files = testFiles();
  assert.ok(files.length > 100, `found only ${files.length} test files`);
  const named = files.flatMap((f) => offences(readFileSync(f, "utf-8"), f).map((o) => `${relative(dirname(TESTS), f)}:${o.line} ${o.what}`));
  assert.equal(named.length, 0, `${named.length} place(s) hand an agent's marks on, or clear them by hand:\n  ${named.join("\n  ")}\n\n${REMEDY}`);
});
