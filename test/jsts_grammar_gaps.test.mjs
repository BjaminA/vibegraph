// Valid TypeScript the pinned grammar stops on (2026-11-27). A field project
// reported thirteen stated rules unverifiable; the cause was ONE line,
//
//   def: import("./jobs").JobDef<any, any>;
//
// an import type with type arguments, which the grammar has no rule for. The
// file read "partly read, 1 construct dropped", and a pass over a partly read
// file is held unverifiable. scripts/frontends/jsts/import_types.mjs blanks
// what the grammar cannot read at the same length and parses that, only when
// the source has errors and only when the repaired parse has fewer.
//
// The second half: the frontend counted only the errors its walk visited, so
// `let x = (1;` read "0 dropped" and the file was called fully read. The count
// is now the tree's own.
//
//   npm run test:jsts-grammar-gaps
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFromSource, getParser } from "../scripts/frontends/jsts/builder.mjs";
import { parseTs, parseErrorCount, maskImportTypeArgs, closingAngle } from "../scripts/frontends/jsts/import_types.mjs";

const dropped = async (src, dialect = "ts") => (await buildFromSource(src, "m", dialect)).dropped;

test("an import type with type arguments, or an array of one, is read whole", async () => {
  for (const src of [
    `interface I { def: import("./jobs").JobDef<any, any>; }`,
    `function f(x: import("./r").T<number>) { return x; }`,
    `let x: import("./r").T<Map<string, () => void>>;`,
    `type A = { rows: import("../server/coverage").PathCoverage[] | null; error?: string };`,
    `const [a, setA] = useState<import("../shared/protocol").ConstraintRecord[]>([]);`,
    `interface P { set?: React.Dispatch<React.SetStateAction<import("../p").Rec[]>>; }`,
    `type B = import("./r").N.Deep<{ a: string }>[];`,
  ]) {
    const raw = (await getParser("ts")).parse(src);
    assert.ok(raw.rootNode.hasError, `the grammar alone stops on: ${src}`);
    assert.equal(await dropped(src), 0, src);
  }
});

test("positions do not move: the mask is the same length, and what follows keeps its line", async () => {
  const src = [
    `import { JOBS, type JobCtx } from "./jobs";`,
    `export interface Cleared {`,
    `  def: import("./jobs").JobDef<`,
    `    any,`,
    `    any`,
    `  >;`,
    `}`,
    `export function clear(name: string) { return JOBS[name]; }`,
  ].join("\n");
  const { text, masked } = maskImportTypeArgs(src);
  assert.equal(masked, 1);
  assert.equal(text.length, src.length);
  assert.equal(text.split("\n").length, src.split("\n").length, "newlines are kept");
  const { ir, dropped: d } = await buildFromSource(src, "m", "ts");
  assert.equal(d, 0);
  const fn = ir.nodes.find((n) => n.type === "function_def" && n.id.endsWith("clear.fn"));
  assert.equal(fn.start_line ?? fn.startLine ?? fn.line, 8, JSON.stringify(fn));
  assert.ok(ir.nodes.some((n) => n.type === "interface_def"), "the interface is a node");
});

test("floors: a source that parses is never touched, and a repair that does not help is not kept", async () => {
  const p = await getParser("ts");
  // an expression, not a type: it parses, so no repair is tried and its text is whole
  const expr = `const m = import("./r").then<Foo>((x) => x);`;
  assert.equal(p.parse(expr).rootNode.hasError, false);
  assert.equal(parseTs(p, expr).rootNode.text, expr);
  // really broken code beside an import type: the import type is repaired, the break is still counted
  const broken = `let a: import("./r").T<number>;\nexport function bad( {\n`;
  assert.ok(await dropped(broken) > 0, "the real error is still dropped");
  // arguments that never close are left alone
  assert.equal(closingAngle(`import("./r").T<number; let y = 2;`, 15), -1);
});

test("a raw control character in a template, and a bare & in JSX text, are read whole", async () => {
  const sep = String.fromCharCode(0);
  assert.equal(await dropped("const key = `${tool}" + sep + "${role}`;"), 0);
  const jsx = `export const B = () => <button>Accept & build</button>;`;
  assert.ok((await getParser("tsx")).parse(jsx).rootNode.hasError);
  assert.equal(await dropped(jsx, "tsx"), 0);
  // a file with JSX text and a real bitwise & still yields its nodes
  const both = `export const B = (a: number, b: number) => { const c = a & b; return <b>Run & stop {c}</b>; };`;
  assert.equal(await dropped(both, "tsx"), 0);
});

test("the count is the tree's own: an error the walk never visits is still dropped", async () => {
  for (const src of [`let x = (1;`, `const a = [1, 2;`, `class C { m() { return 1 }`, `x = 1 +;`, `type T = W<any> extends ;`]) {
    const tree = (await getParser("ts")).parse(src);
    assert.ok(tree.rootNode.hasError, src);
    const d = await dropped(src);
    assert.ok(d > 0, `"${src}" read as fully read (dropped ${d})`);
    assert.ok(d >= parseErrorCount(parseTs(await getParser("ts"), src)), src);
  }
  assert.equal(await dropped(`export function ok(a: number) { return a + 1; }`), 0);
});

test("the same floor in the C++, Rust and bash frontends (C++ and Rust undercounted too)", async () => {
  const cpp = await import("../scripts/frontends/cpp/parse_cpp.mjs");
  const rust = await import("../scripts/frontends/rust/parse_rust.mjs");
  const bash = await import("../scripts/frontends/bash/builder.mjs");
  const cases = [
    [cpp, ["int g() { return (1; }", "int h() { int a[ = 3; return 0; }", "int f( { return 1; }"], "int ok() { return 1; }"],
    [rust, ["fn f( { 1 }", "fn g() -> i32 { (1 }", "fn h() { let a = [1, 2; }", "struct S { a: i32"], "fn ok() -> i32 { 1 }"],
    [bash, ["x=$(echo hi", "if true; then echo a"], "echo ok"],
  ];
  // the three return their count in two shapes: on the result, or on its builder
  const count = async (mod, src) => { const r = await mod.buildFromSource(src, "m"); return r.dropped ?? r.builder.dropped; };
  for (const [mod, broken, clean] of cases) {
    for (const src of broken) {
      assert.ok(await mod.sourceHasParseErrors(src), src);
      assert.ok(await count(mod, src) > 0, `"${src}" read as fully read`);
    }
    assert.equal(await count(mod, clean), 0, clean);
  }
});

test("this repository's own files that the grammar stopped on now read whole", async () => {
  for (const f of ["src/shared/protocol.ts", "src/shared/plan_types.ts", "src/server/stack.ts", "src/mcp/context.ts", "src/webview/App.tsx", "src/webview/ChangesetGate.tsx"]) {
    const src = readFileSync(f, "utf-8");
    const dialect = f.endsWith(".tsx") ? "tsx" : "ts";
    assert.ok((await getParser(dialect)).parse(src).rootNode.hasError, `${f}: the grammar alone stops on it`);
    assert.equal(await dropped(src, dialect), 0, f);
  }
  // deliberately broken fixtures stay broken
  assert.ok(await dropped(readFileSync("test/fixtures/webstack/next_demo/lib/degraded.ts", "utf-8")) > 0);
});

// 2026-11-28, the same project on 0.58.1: four more files that compile clean
// read as partly read, so thirteen rules stayed undecidable.
test('a call whose type arguments hold an import type is read whole (the test-mock idiom)', async () => {
  for (const src of [
    'vi.mock("node:crypto", async (importOriginal) => { const actual = await importOriginal<typeof import("node:crypto")>(); return { ...actual, id: () => "x" }; });',
    'vi.mock("./events", async (original) => ({ ...(await original<typeof import("./events")>()), announce: vi.fn() }));',
    'const a = f<import("./r").T>();',
    'const b = f<typeof import("./r").y>();',
  ]) {
    assert.ok((await getParser('ts')).parse(src).rootNode.hasError, 'the grammar alone stops on: ' + src);
    const r = await buildFromSource(src, 'm', 'ts');
    assert.equal(r.dropped, 0, src);
  }
  // the calls around the blanked arguments are still nodes
  const r = await buildFromSource('async function g() { const actual = await load<typeof import("./r")>(); return use(actual); }', 'm', 'ts');
  const called = r.ir.nodes.map((n) => n.callTarget || n.funcName).filter(Boolean);
  assert.ok(called.includes('load') && called.includes('use'), JSON.stringify(called));
});

test('two comparisons the grammar takes for type arguments are read whole', async () => {
  const src = [
    'function flags(m: any, r: any, v: number) {',
    '  return {',
    '    low: m.total !== undefined && m.total < 0,',
    '    high: r.ratio !== null && r.ratio > 2.0,',
    '    higher: r.ratio !== null && r.ratio > 5.0,',
    '    drop: r.change !== null && r.change < -10,',
    '    shrink: r.assets !== null && r.assets < -15,',
    '    owed: m.owed !== undefined &&',
    '      m.owed > (m.cash || 0),',
    '    heavy: v > (m.assets || 0) * 3,',
    '    checked: check(m),',
    '  };',
    '}',
  ].join('\n');
  assert.ok((await getParser('ts')).parse(src).rootNode.hasError, 'the grammar alone stops on it');
  const r = await buildFromSource(src, 'm', 'ts');
  assert.equal(r.dropped, 0);
  assert.ok(r.ir.nodes.some((n) => (n.funcName || n.callTarget) === 'check'), 'a call after the comparisons is a node');
  // the text the IR keeps is the source's own, never the repaired one
  assert.ok(!JSON.stringify(r.ir).includes('m.total + 0'));
});

test('the new repairs never hide a real error or harm a clean file', async () => {
  assert.ok(await dropped('const a = f<typeof import("./r")>(; const b = 1 < 2;') > 0);
  assert.ok(await dropped('const c = { low: m.total < 0, high: (v > 2;') > 0);
  assert.equal(await dropped('const m = new Map < string, number > (); const ok = 1 < 2 && 3 > (1);'), 0);
});
