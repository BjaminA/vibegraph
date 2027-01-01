// Every expression form that can hold a call, against whether the call
// collector counts it (2026-11-15, after PR #28). The verdict contract guards
// how a verdict is formed; it does not guard which calls reach it. PR #28's
// false pass was in that second half: an unresolved call in an assignment or a
// return was never a candidate. This table answers once whether there are more.
//
// For each form, one file calls `charge` twice: once linked (imported from the
// project's own module) and once unlinked (through a module the linker cannot
// resolve). A form is COUNTED when the linked call is a reference fact and the
// unlinked one is an unresolved fact. A form that is neither is a hole: a
// callers-only rule over it would read pass where it should not.
//
//   npm run test:call-forms
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildQualityFacts } from "../src/server/quality/facts.ts";

// @C@ is where the call goes (@OPT@: an optional call); a form is Python or TS source with it in place.
const PY_FORMS = {
  "bare statement": "    @C@",
  "assignment": "    x = @C@",
  "annotated assignment": "    x: int = @C@",
  "augmented assignment": "    x = 0\n    x += @C@",
  "tuple unpacking": "    x, y = @C@",
  "walrus": "    if (y := @C@):\n        pass",
  "return": "    return @C@",
  "return of a tuple": "    return @C@, 2",
  "yield": "    yield @C@",
  "await": "    await @C@",
  "if condition": "    if @C@:\n        pass",
  "while condition": "    while @C@:\n        break",
  "for iterable": "    for _ in @C@:\n        pass",
  "with item": "    with @C@:\n        pass",
  "argument of another call": "    print(@C@)",
  "keyword argument": "    print(end=@C@)",
  "starred argument": "    print(*@C@)",
  "chained method": "    @C@.bit_length()",
  "attribute of the result": "    x = @C@.real",
  "subscript of the result": "    x = @C@[0]",
  "binary operator": "    x = 1 + @C@",
  "boolean operator": "    x = a or @C@",
  "unary not": "    x = not @C@",
  "comparison": "    x = @C@ == 2",
  "ternary": "    x = 1 if a else @C@",
  "f-string": "    x = f\"{@C@}\"",
  "list literal": "    x = [@C@]",
  "dict literal": "    x = {'k': @C@}",
  "list comprehension": "    x = [@C@ for _ in range(2)]",
  "generator in a call": "    x = sum(@C@ for _ in range(2))",
  "lambda body": "    g = lambda: @C@",
  "default argument": "    def g(v=@C@):\n        return v",
  "assert": "    assert @C@",
  "raise": "    raise @C@",
  "try body": "    try:\n        @C@\n    except Exception:\n        pass",
  "except body": "    try:\n        pass\n    except Exception:\n        @C@",
  "finally body": "    try:\n        pass\n    finally:\n        @C@",
  "nested function body": "    def inner():\n        @C@\n    return inner",
}
const PY_TOP_FORMS = {
  "module-level assignment": "x = @C@",
  "module-level statement": "@C@",
  "class body": "class K:\n    v = @C@",
  "decorator": "@@C@\ndef g():\n    pass",
}

const TS_FORMS = {
  "bare statement": "  @C@;",
  "const": "  const x = @C@;",
  "let reassignment": "  let x = 0;\n  x = @C@;",
  "compound assignment": "  let x = 0;\n  x += @C@;",
  "destructuring": "  const [x, y] = @C@;",
  "return": "  return @C@;",
  "await": "  await @C@;",
  "if condition": "  if (@C@) {}",
  "while condition": "  while (@C@) { break; }",
  "for-of iterable": "  for (const _ of @C@) {}",
  "argument of another call": "  console.log(@C@);",
  "spread argument": "  console.log(...@C@);",
  "chained method": "  @C@.toFixed();",
  "property of the result": "  const x = @C@.length;",
  "element of the result": "  const x = @C@[0];",
  "binary operator": "  const x = 1 + @C@;",
  "logical operator": "  const x = a || @C@;",
  "nullish": "  const x = a ?? @C@;",
  "unary not": "  const x = !@C@;",
  "ternary": "  const x = a ? 1 : @C@;",
  "template literal": "  const x = `${@C@}`;",
  "array literal": "  const x = [@C@];",
  "object literal": "  const x = { k: @C@ };",
  "arrow body": "  const g = () => @C@;",
  "arrow block": "  const g = () => { @C@; };",
  "default parameter": "  function g(v = @C@) { return v; }",
  "throw": "  throw @C@;",
  "try body": "  try { @C@; } catch {}",
  "catch body": "  try {} catch { @C@; }",
  "optional call": "  @OPT@;",
}
const TS_TOP_FORMS = {
  "module-level const": "export const x = @C@;",
  "module-level statement": "@C@;",
  "class field": "export class K { v = @C@; }",
}

const fill = (form, call, opt) => form.replace(/@C@/g, call).replace(/@OPT@/g, opt ?? call);

const roots = [];
after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

function project(files) {
  const root = mkdtempSync(join(tmpdir(), "vg-forms-"));
  roots.push(root);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

function table(root, files, lang) {
  const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  const facts = buildQualityFacts({ envelope: env, root, commit: "HEAD" });
  const rows = [];
  // the linked call and the unlinked one each in a file of its own: two
  // assignments to one name in one scope share a node id (a separate row)
  for (const [lf, uf, form] of files) {
    const linked = facts.references.some((r) => r.fromFile === lf && r.toName === "charge");
    const unlinked = facts.unresolved.some((u) => u.file === uf && /(^|\.)charge$/.test(u.label));
    const parsed = !!env.files[lf] && !!env.files[uf];
    rows.push({ lang, form, parsed, linked, unlinked });
  }
  return rows;
}

function pythonRows() {
  const files = { "acme/__init__.py": "", "acme/billing.py": "def charge(n):\n    return n\n", "forms/__init__.py": "" };
  const list = [];
  let i = 0;
  for (const [form, body] of Object.entries(PY_FORMS)) {
    const n = String(++i).padStart(2, "0");
    const asy = form === "await" ? "async " : "";
    files[`forms/l${n}.py`] = `from acme.billing import charge\n\n\n${asy}def run(a):\n${fill(body, "charge(1)")}\n`;
    files[`forms/u${n}.py`] = `import importlib\n\n\n${asy}def run(a):\n    b = importlib.import_module("acme.billing")\n${fill(body, "b.charge(1)")}\n`;
    list.push([`forms/l${n}.py`, `forms/u${n}.py`, form]);
  }
  for (const [form, body] of Object.entries(PY_TOP_FORMS)) {
    const n = String(++i).padStart(2, "0");
    files[`forms/l${n}.py`] = `from acme.billing import charge\n\n${fill(body, "charge(1)")}\n`;
    files[`forms/u${n}.py`] = `import importlib\n\nb = importlib.import_module("acme.billing")\n${fill(body, "b.charge(1)")}\n`;
    list.push([`forms/l${n}.py`, `forms/u${n}.py`, form]);
  }
  // the same name assigned twice in one scope, one call linked and one not: a node id they share
  files["forms/twice.py"] = `import importlib\nfrom acme.billing import charge\n\n\ndef run(a):\n    b = importlib.import_module("acme.billing")\n    x = charge(1)\n    x = b.charge(2)\n`;
  list.push(["forms/twice.py", "forms/twice.py", "one name assigned twice, one call linked"]);
  return table(project(files), list, "python");
}

function tsRows() {
  const files = {
    "package.json": "{\"type\": \"module\"}\n",
    "src/billing.ts": "export function charge(n: number): any { return n; }\n",
  };
  const list = [];
  let i = 0;
  for (const [form, body] of Object.entries(TS_FORMS)) {
    const n = String(++i).padStart(2, "0");
    files[`src/forms/l${n}.ts`] = `import { charge } from "../billing";\n\nexport async function run(a: any): Promise<any> {\n${fill(body, "charge(1)", "charge?.(1)")}\n}\n`;
    files[`src/forms/u${n}.ts`] = `declare const b: any;\n\nexport async function run(a: any): Promise<any> {\n${fill(body, "b.charge(1)", "b.charge?.(1)")}\n}\n`;
    list.push([`src/forms/l${n}.ts`, `src/forms/u${n}.ts`, form]);
  }
  for (const [form, body] of Object.entries(TS_TOP_FORMS)) {
    const n = String(++i).padStart(2, "0");
    files[`src/forms/l${n}.ts`] = `import { charge } from "../billing";\n\n${fill(body, "charge(1)")}\n`;
    files[`src/forms/u${n}.ts`] = `declare const b: any;\n\n${fill(body, "b.charge(1)")}\n`;
    list.push([`src/forms/l${n}.ts`, `src/forms/u${n}.ts`, form]);
  }
  return table(project(files), list, "typescript");
}

test("every form that can hold a call: the collector counts it, linked and unlinked", () => {
  const rows = [...pythonRows(), ...tsRows()];
  const mark = (b) => (b ? "yes" : "NO ");
  console.log("\n| language | form | linked call counted | unlinked call counted |\n|---|---|---|---|");
  for (const r of rows) console.log(`| ${r.lang} | ${r.form} | ${r.parsed ? mark(r.linked) : "not parsed"} | ${r.parsed ? mark(r.unlinked) : "not parsed"} |`);
  const holes = rows.filter((r) => !r.parsed || !r.linked || !r.unlinked);
  console.log(`\n${rows.length} forms, ${holes.length} with a call the collector does not count`);
  assert.deepEqual(holes.map((r) => `${r.lang}: ${r.form}${r.linked ? "" : " (linked)"}${r.unlinked ? "" : " (unlinked)"}`), []);
});
