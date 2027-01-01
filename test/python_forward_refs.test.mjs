// A Python call to a function or class defined further down the file.
// A function body runs after its module has been read,
// so the call can name a def below it. The parser linked only upwards. Now
// scripts/forward_refs.py adds the missing edge where the file leaves one
// possible answer, and nothing where it leaves two.
//
// The sources are written inline to a private temporary folder, so this file
// also runs on a commit without the step and fails there on the missing links.
//
//   npm run test:python-forward-refs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { checkConstraint } from "../src/server/constraint_grammar.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = mkdtempSync(join(tmpdir(), "vg-forward-refs-"));
// A build clears what killed runs left in the temporary folder: this one's only.
const TMP = Object.fromEntries(["TMPDIR", "TMP", "TEMP"].map((k) => [k, process.env[k]]));
for (const k of Object.keys(TMP)) process.env[k] = DIR;
const PYENV = { ...process.env, PYTHONPATH: join(ROOT, ".pydeps"), VG_NODE: process.execPath };
after(() => {
  for (const [k, v] of Object.entries(TMP)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(DIR, { recursive: true, force: true });
});

const LOW = "def low():\n    return 1\n";
const LATER = "class Later:\n    @classmethod\n    def make(cls):\n        return cls()\n\n    def run(self):\n        return 1\n";

let runs = 0;
/** {name: source} -> {name: the parsed file} */
function parse(sources) {
  const dir = join(DIR, `run${++runs}`);
  mkdirSync(dir);
  const names = Object.keys(sources);
  names.forEach((n, i) => writeFileSync(join(dir, `f${i}.py`), sources[n]));
  const r = spawnSync("python3", [join(ROOT, "scripts/parse_cst.py"), "--batch", "--workers", "1"], {
    cwd: ROOT, env: PYENV, encoding: "utf-8", input: names.map((_, i) => `${join(dir, `f${i}.py`)}\t`).join("\n"),
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.errors, {}, "every source parses");
  return Object.fromEntries(names.map((n, i) => [n, out.files[join(dir, `f${i}.py`)]]));
}

const refs = (ir) => ir.edges.filter((e) => e.type === "reference").map((e) => `${e.source} -> ${e.target}`).sort();
const to = (ir, target) => refs(ir).filter((r) => r.endsWith(` -> ${target}`));

/** No call in any of these sources is linked to the module-level `low`. */
function noneLinked(sources, target = "module/low.fn") {
  for (const [name, ir] of Object.entries(parse(sources))) assert.deepEqual(to(ir, target), [], name);
}

/** Each body has the same links with `def` below it as with `def` above it, and at least one. */
function sameEitherWay(bodies, def = LOW, target = "module/low.fn") {
  const sources = {};
  for (const [name, body] of Object.entries(bodies)) {
    sources[`${name}: below`] = `${body}\n\n${def}`;
    sources[`${name}: above`] = `${def}\n\n${body}\n`;
  }
  const parsed = parse(sources);
  for (const name of Object.keys(bodies)) {
    const above = refs(parsed[`${name}: above`]);
    assert.ok(above.some((r) => r.endsWith(` -> ${target}`)), `${name}: the control, the def above, has a link`);
    assert.deepEqual(refs(parsed[`${name}: below`]), above, name);
  }
}

test("the file in the issue: the call above the function and the call below it both link", () => {
  const app = (call) => `def above():\n    ${call}\n\n\n${LOW}\n\ndef after():\n    ${call}\n`;
  const p = parse({ return: app("return low()"), assignment: app("x = low()"), bare: app("low()") });
  assert.deepEqual(to(p.return, "module/low.fn"), ["module/above.fn/return@0 -> module/low.fn", "module/after.fn/return@0 -> module/low.fn"]);
  assert.deepEqual(to(p.assignment, "module/low.fn"), ["module/above.fn/x.assign -> module/low.fn", "module/after.fn/x.assign -> module/low.fn"]);
  assert.deepEqual(to(p.bare, "module/low.fn"), ["module/above.fn/low.call -> module/low.fn", "module/after.fn/low.call -> module/low.fn"]);
});

test("the added edge has the shape of an edge to a function above", () => {
  const { a } = parse({ a: `def above():\n    return low()\n\n\n${LOW}` });
  assert.deepEqual(a.edges.filter((e) => e.type === "reference"), [{ source: "module/above.fn/return@0", target: "module/low.fn", type: "reference" }]);
});

test("every node type that carries a call links the same with the function below as above", () => {
  const inFn = (body) => `def f(a, b):\n${body.split("\n").map((l) => `    ${l}`).join("\n")}`;
  const forms = {
    "return": "return low()", "bare": "low()", "assignment": "x = low()", "annotated assignment": "x: int = low()",
    "augmented assignment": "a += low()", "unpacking": "x, y = low()", "raise": "raise low()", "raise from": "raise a from low()",
    "with": "with low():\n    pass", "with as": "with low() as h:\n    pass", "second with item": "with a, low() as h:\n    pass",
    "if": "if low():\n    pass", "elif": "if a:\n    pass\nelif low():\n    pass", "while": "while low():\n    pass",
    "for iterable": "for i in low():\n    pass", "for body": "for i in a:\n    low()", "nested argument": "print(len(low()))",
    "keyword argument": "print(end=low())", "starred argument": "print(*low())", "argument of a returned call": "return len(low())",
    "attribute of the result": "return low().real", "subscript": "return low()[0]", "index": "return a[low()]", "slice": "return a[low():]",
    "boolean": "return a or low()", "not": "return not low()", "comparison": "return 1 < low() < 3", "arithmetic": "return 1 + low()",
    "either arm of a ternary": "return low() if a else low()", "f-string": "return f'{low()}'", "literals": "return [low(), {low(): low()}, {low()}]",
    "assert": "assert low(), low()", "walrus": "if (y := low()):\n    pass", "yield": "yield low()", "delete": "del a[low()]",
    "try": "try:\n    low()\nexcept ValueError:\n    low()\nelse:\n    low()\nfinally:\n    low()",
    "match": "match low():\n    case 1 if low():\n        low()", "attribute of the function": "return low.cache_clear()",
    "global read": "global low\nreturn low()",
  };
  sameEitherWay({ ...Object.fromEntries(Object.entries(forms).map(([k, v]) => [k, inFn(v)])), "await": "async def f():\n    return await low()" });
});

test("a function that calls itself keeps its one link", () => {
  const { a } = parse({ a: "def low(n):\n    return low(n - 1)\n" });
  assert.deepEqual(refs(a), ["module/low.fn/return@0 -> module/low.fn"]);
});

test("two functions that call each other link both ways", () => {
  const { a } = parse({ a: "def a():\n    return b()\n\n\ndef b():\n    return a()\n" });
  assert.deepEqual(refs(a), ["module/a.fn/return@0 -> module/b.fn", "module/b.fn/return@0 -> module/a.fn"]);
});

test("nested scopes: a method body, a nested function and a class inside a function link", () => {
  sameEitherWay({
    "method": "class K:\n    def go(self):\n        return low()",
    "call in a nested function": "def f():\n    def g():\n        return low()\n    return g",
    "method of a nested class": "def f():\n    class K:\n        def go(self):\n            return low()\n    return K",
    "class body inside a function": "def f():\n    class K:\n        v = low()\n    return K",
    "default of a nested function": "def f():\n    def g(v=low()):\n        return v\n    return g",
    "decorator inside a function": "def f():\n    @low()\n    def g():\n        pass\n    return g",
  });
});

test("nested scopes: a class attribute or method of the same name does not hide the function from a method body", () => {
  sameEitherWay({
    "attribute": "class K:\n    low = 1\n\n    def go(self):\n        return low()",
    "method": "class K:\n    def low(self):\n        return low()",
  });
});

test("a lambda or a comprehension inside a function body links", () => {
  sameEitherWay({
    "lambda": "def f():\n    return lambda: low()", "lambda default": "def f():\n    return lambda low=low(): 1",
    "list": "def f(a):\n    return [low() for x in a if low()]", "generator": "def f(a):\n    return sum(low() for x in a)",
    "dict": "def f(a):\n    return {low(): low() for x in a}", "first iterable": "def f():\n    return [low for low in low()]",
  });
});

test("shadowing: a parameter of the same name, of every kind", () => {
  noneLinked(Object.fromEntries(["low", "low=None", "*low", "**low", "*, low", "low, /", "low: int = 1"]
    .map((p) => [p, `def f(${p}):\n    return low()\n\n\n${LOW}`])));
});

test("shadowing: a parameter of an enclosing function", () => {
  noneLinked({ a: `def f(low):\n    def g():\n        return low()\n    return g\n\n\n${LOW}` });
});

test("shadowing: a local name bound anywhere in the function", () => {
  const forms = {
    "assignment": "low = a", "assignment after the call": "low()\nlow = a", "unpacking": "x, (low, *y) = a", "starred": "x, *low = a",
    "augmented": "low += 1", "annotation only": "low: int", "for": "for low in a:\n    pass", "with": "with a as low:\n    pass",
    "except": "try:\n    pass\nexcept ValueError as low:\n    pass", "walrus": "if (low := a):\n    pass",
    "walrus in a comprehension": "[(low := x) for x in a]", "del": "del low", "match": "match a:\n    case [low]:\n        pass",
    "match as": "match a:\n    case int() as low:\n        pass", "match star": "match a:\n    case [1, *low]:\n        pass",
    "match rest": "match a:\n    case {'k': 1, **low}:\n        pass",
  };
  noneLinked(Object.fromEntries(Object.entries(forms).map(([k, v]) => [k, `def f(a):\n${v.split("\n").map((l) => `    ${l}`).join("\n")}\n    return low()\n\n\n${LOW}`])));
});

test("shadowing: a nested def is the one linked, and a nested class hides the function too", () => {
  const p = parse({
    def: `def f():\n    def low():\n        return 2\n    return low()\n\n\n${LOW}`,
    class: `def f():\n    class low:\n        pass\n    return low()\n\n\n${LOW}`,
  });
  assert.deepEqual(refs(p.def), ["module/f.fn/return@0 -> module/f.fn/low.fn"]);
  assert.deepEqual(to(p.class, "module/low.fn"), []);
});

test("shadowing: a comprehension target", () => {
  noneLinked({
    "element": `def f(a):\n    return [low() for low in a]\n\n\n${LOW}`,
    "condition": `def f(a):\n    return {x for x, low in a if low()}\n\n\n${LOW}`,
    "second iterable": `def f(a):\n    return [x for low in a for x in low()]\n\n\n${LOW}`,
    "outer comprehension": `def f(a):\n    return [[low() for x in a] for low in a]\n\n\n${LOW}`,
  });
});

test("shadowing: a comprehension target does not reach past its comprehension", () => {
  sameEitherWay({ a: "def f(a):\n    x = [low for low in a]\n    return low()" });
});

test("shadowing: a lambda parameter", () => {
  noneLinked({ a: `def f():\n    return lambda low: low()\n\n\n${LOW}`, b: `def f():\n    return lambda *low: [low() for x in y]\n\n\n${LOW}` });
});

test("shadowing: a local import, plain, renamed and of a package", () => {
  noneLinked({
    from: `def f():\n    from other import low\n    return low()\n\n\n${LOW}`, as: `def f():\n    import other as low\n    return low()\n\n\n${LOW}`,
    package: `def f():\n    import low.part\n    return low()\n\n\n${LOW}`,
  });
});

test("shadowing: a name bound in a class body hides the function from that class body", () => {
  noneLinked({ a: `def f():\n    class K:\n        low = int\n        v = low()\n    return K\n\n\n${LOW}` });
});

test("shadowing: a type parameter", () => {
  noneLinked({ a: `def f[low]():\n    return low()\n\n\n${LOW}`, b: `class K[low]:\n    def go(self):\n        return low()\n\n\n${LOW}` });
});

test("a private name inside a class is renamed by Python, so it does not link", () => {
  noneLinked({ a: "class K:\n    def go(self):\n        return __low()\n\n\ndef __low():\n    return 1\n" }, "module/__low.fn");
  sameEitherWay({ a: "def f():\n    return __low()" }, "def __low():\n    return 1\n", "module/__low.fn");
});

const ABOVE = "def above():\n    return low()\n\n\n";

test("duplicate names: a function defined twice below the call has no link, and a call after them keeps today's", () => {
  const p = parse({ a: `${ABOVE}${LOW}\n\n${LOW}\n\ndef after():\n    return low()\n` }).a;
  assert.deepEqual(refs(p), ["module/after.fn/return@0 -> module/low.fn@1"]);
});

test("duplicate names: a def under a condition, a try, a loop or a with is not linked", () => {
  const indented = LOW.replace(/^(?=.)/gm, "    ");
  noneLinked(Object.fromEntries(["if x:", "try:", "for x in y:", "while x:", "with x:"]
    .map((h) => [h, `${ABOVE}${h}\n${indented}${h === "try:" ? "finally:\n    pass\n" : ""}`])));
  noneLinked({ "both arms": `${ABOVE}if x:\n${indented}else:\n${indented}` }, "module/if@0/low.fn");
});

test("duplicate names: the name rebound at module level by any form", () => {
  const forms = ["low = wrap(low)", "x = low = 1", "x, low = y", "low += 1", "low: int = 1", "for low in y:\n    pass", "with y as low:\n    pass",
    "try:\n    pass\nexcept ValueError as low:\n    pass", "if (low := y):\n    pass", "z = [(low := x) for x in y]", "match y:\n    case low:\n        pass",
    "if y:\n    low = 1", "try:\n    low = 1\nfinally:\n    pass", "while y:\n    low = 1", "class low:\n    pass", "type low = int"];
  noneLinked(Object.fromEntries(forms.flatMap((f) => [[`after: ${f}`, `${ABOVE}${LOW}\n${f}\n`], [`before: ${f}`, `${f}\n\n\n${ABOVE}${LOW}`]])));
});

test("duplicate names: the name also imported", () => {
  const forms = ["from other import low", "from other import x as low", "import low", "import low.part", "try:\n    from other import low\nexcept ImportError:\n    pass"];
  noneLinked(Object.fromEntries(forms.flatMap((f) => [[`after: ${f}`, `${ABOVE}${LOW}\n${f}\n`], [`before: ${f}`, `${f}\n\n\n${ABOVE}${LOW}`]])));
});

test("duplicate names: a module-level annotation with no value is not a second binding", () => {
  // written above the call it already has an edge of today's, to the annotation, which stays
  const p = parse({ between: `${ABOVE}low: object\n\n\n${LOW}`, first: `low: object\n\n\n${ABOVE}${LOW}` });
  assert.deepEqual(refs(p.between), ["module/above.fn/return@0 -> module/low.fn"]);
  assert.deepEqual(refs(p.first), ["module/above.fn/return@0 -> module/low.assign"]);
});

test("a `global` in a function that rebinds the name: no link", () => {
  noneLinked(Object.fromEntries(["low = 1", "def low():\n        pass", "import low", "del low", "for low in y:\n        pass"]
    .map((f) => [f, `${ABOVE}${LOW}\n\ndef swap():\n    global low\n    ${f}\n`])));
});

test("a `global` that is only read is not a rebinding", () => {
  sameEitherWay({ a: "def f():\n    global low\n    return low()\n\n\ndef g():\n    return low()" });
});

test("`del` at module level: no link", () => {
  noneLinked({ a: `${ABOVE}${LOW}\ndel low\n`, b: `${ABOVE}${LOW}\ndel (x, low)\n` });
});

test("a star import after the function: no link, and one before it leaves the function the answer", () => {
  noneLinked({ a: `${ABOVE}${LOW}\nfrom other import *\n`, b: `${ABOVE}${LOW}\ntry:\n    from other import *\nexcept ImportError:\n    pass\n` });
  const { a } = parse({ a: `from other import *\n\n\n${ABOVE}${LOW}` });
  assert.deepEqual(refs(a), ["module/above.fn/return@0 -> module/low.fn"]);
});

test("positions that run while the module is read never link to a function below", () => {
  const forms = ["x = low()", "low()", "if low():\n    pass", "for i in low():\n    pass", "with low() as h:\n    pass", "class K:\n    v = low()",
    "class K:\n    class J:\n        low()", "@low()\ndef g():\n    pass", "class K:\n    @low()\n    def g(self):\n        pass", "def g(v=low()):\n    pass",
    "def g(*, v=low()):\n    pass", "class K:\n    def g(self, v=low()):\n        pass", "class K(low()):\n    pass", "class K(metaclass=low()):\n    pass",
    "def g(v: low()):\n    pass", "def g() -> low():\n    pass", "g = lambda: low()", "class K:\n    g = lambda self: low()", "xs = [low() for x in y]",
    "xs = list(low() for x in y)"];
  noneLinked(Object.fromEntries(forms.map((f) => [f, `${f}\n\n\n${LOW}`])));
});

test("an annotation inside a function body may never run, so it does not link", () => {
  noneLinked({ a: `def f():\n    x: low() = 1\n    return x\n\n\n${LOW}`, b: `def f():\n    def g(v: low()) -> low():\n        pass\n    return g\n\n\n${LOW}` });
});

test("Later() and Later.make() link to a class below as to one above, and Later().run() links nowhere in either order", () => {
  sameEitherWay({ call: "def f():\n    return Later()", method: "def f():\n    return Later.make()", assigned: "def f():\n    x = Later()\n    return x.run()", raised: "def f():\n    raise Later()" },
    LATER, "module/Later.class");
  const p = parse({ below: `def f():\n    return Later().run()\n\n\n${LATER}`, above: `${LATER}\n\ndef f():\n    return Later().run()\n` });
  assert.deepEqual(to(p.below, "module/Later.class"), []);
  assert.deepEqual(to(p.above, "module/Later.class"), []);
});

test("an undefined name stays without a link", () => {
  const { a } = parse({ a: `def f():\n    missing()\n    self.low()\n    x.low()\n    return missing\n\n\n${LOW}` });
  assert.deepEqual(refs(a), []);
});

// The check on real code asks libcst's own ScopeProvider, not the step under test.
const CORPUS = `
import json, os, sys
root = sys.argv[1]
sys.path.insert(0, os.path.join(root, "scripts"))
import parse_cst
import libcst as cst
import libcst.metadata as meta

# The file with the step off is what the step is given; with it on, what it returns.
step = getattr(parse_cst, "link_forward_references", None)
given = {}

def watched(wrapper, nodes, edges):
    given["edges"], given["nodes"] = json.dumps(edges), json.dumps(nodes)
    result = step(wrapper, nodes, edges)
    given["nodes_after"] = json.dumps(nodes)
    return result

if step:
    parse_cst.link_forward_references = watched

def why_wrong(wrapper, scopes, positions, parents, ir, edge):
    at = lambda n: (positions[n].start.line, positions[n].start.column, positions[n].end.line, positions[n].end.column)
    nodes = {n["id"]: n for n in ir["nodes"]}
    place = lambda n: (n["line"], n["col"], n["endLine"], n["endCol"])
    source, target = nodes[edge["source"]], nodes[edge["target"]]
    if set(edge) != {"source", "target", "type"} or edge["type"] != "reference":
        return "shape"
    found = [n for n in positions if at(n) == place(source) and isinstance(n, (cst.Call, cst.Assign, cst.AnnAssign, cst.AugAssign, cst.Return, cst.Raise))]
    if len(found) != 1:
        return f"{len(found)} call sites"
    call = found[0]
    if not isinstance(call, cst.Call):
        call = call.exc if isinstance(call, cst.Raise) else call.value
    head = call.func
    while isinstance(head, cst.Attribute):
        head = head.value
    known = list(scopes[head][head.value])
    if len(known) != 1 or not isinstance(known[0].scope, meta.GlobalScope):
        return f"{len(known)} meanings"
    definition = getattr(known[0], "node", None)
    if not isinstance(definition, (cst.FunctionDef, cst.ClassDef)) or not any(definition is s for s in wrapper.module.body):
        return "not a def in the module body"
    if at(definition) != place(target):
        return "another def"
    if at(definition) < at(call):
        return "the def is above"
    child, node = call, parents[call]
    while not isinstance(node, cst.Module):
        if isinstance(node, cst.FunctionDef) and child is node.body:
            return None
        child, node = node, parents[node]
    return "not in a function body"

def read(path):
    out = {"files": 0, "added": 0, "changed": [], "wrong": []}
    try:
        after = parse_cst.parse_file(path, stamp_sql=False)
    except (cst.ParserSyntaxError, UnicodeDecodeError):
        return out  # a fixture that is broken on purpose
    out["files"] = 1
    if not step:
        return out
    rel = os.path.relpath(path, root)
    before = json.loads(given["edges"])
    if after["edges"][:len(before)] != before or given["nodes"] != given["nodes_after"]:
        out["changed"].append(rel)
    added = after["edges"][len(before):]
    out["added"] = len(added)
    if added:
        wrapper = meta.MetadataWrapper(cst.parse_module(open(path, encoding="utf-8").read()))
        facts = [wrapper.resolve(p) for p in (meta.ScopeProvider, meta.PositionProvider, meta.ParentNodeProvider)]
        for edge in added:
            reason = why_wrong(wrapper, *facts, after, edge)
            if reason:
                out["wrong"].append(f"{rel}: {edge['source']} -> {edge['target']}: {reason}")
    return out

paths = []
for folder in sys.argv[2:]:
    for where, dirs, names in os.walk(os.path.join(root, folder)):
        dirs[:] = [d for d in dirs if d not in ("node_modules", "__pycache__", ".git")]
        paths += [os.path.join(where, n) for n in names if n.endswith(".py")]
try:
    import multiprocessing
    with multiprocessing.get_context("fork").Pool(min(8, os.cpu_count() or 1)) as pool:
        results = pool.map(read, sorted(paths), chunksize=4)
except ValueError:  # no fork on this system
    results = [read(p) for p in sorted(paths)]
total = {"files": 0, "added": 0, "changed": [], "wrong": []}
for result in results:
    for key in total:
        total[key] += result[key]
print(json.dumps(total))
`;

test("no existing edge is removed or changed, over every Python file here, and every added edge meets the rule", () => {
  const probe = join(DIR, "corpus.py");
  writeFileSync(probe, CORPUS);
  const r = spawnSync("python3", [probe, ROOT, "scripts", "examples", "test/fixtures"], { cwd: DIR, env: PYENV, encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.ok(out.files > 100, `${out.files} files read`);
  assert.deepEqual(out.changed, []);
  assert.deepEqual(out.wrong, []);
  assert.ok(out.added > 0, "this repository has calls to functions below them, and none was linked");
});

test("callers-only on `low`, allowing only `after`: violated, naming the callers above it", () => {
  const root = join(DIR, "rule");
  mkdirSync(root);
  writeFileSync(join(root, "app.py"), `def above():\n    return low()\n\n\ndef kept():\n    x = low()\n    return x\n\n\ndef bare():\n    low()\n\n\n${LOW}\n\ndef after():\n    return low()\n\n\nif __name__ == "__main__":\n    above()\n    kept()\n    bare()\n    after()\n`);
  const { envelope } = buildPolyglotEnvelope(root, { skipSystem: true });
  const facts = buildQualityFacts({ envelope, root, commit: "HEAD" });
  const r = checkConstraint(facts, { rule: "callers-only", target: "low", functions: ["after"] });
  assert.equal(r.verdict, "violated", r.reason);
  assert.deepEqual([...r.offenders].sort(), ["app.py:module/above.fn/return@0", "app.py:module/bare.fn/low.call", "app.py:module/kept.fn/x.assign"]);
});
