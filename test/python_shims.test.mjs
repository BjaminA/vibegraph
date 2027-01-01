// Python imports through shims, sys.path roots and imported constants
// (2026-10-29/30, scripts/cross_file_link.py + src/server/imported_constants.ts,
// from a field review: a package split into modules kept its old names
// working through shims, a command put src/ on sys.path itself, and every
// call through either linked to nothing; a regex or table another file
// defines read "project code, unlinked" at every use).
// Fixture test/fixtures/python_layout/shim_demo.
//
//   npm run test:python-shims
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { attributeBoundary, effectFromRole } from "../src/shared/stack_attribution.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/python_layout/shim_demo");
const RUN = "tools/run.py";

let env, stack, thread;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE).envelope;
  stack = buildStackIndex(env, FIXTURE);
  thread = env.threads.find((t) => t.entryPointId === `${RUN}:main`);
});
const refs = () => Object.fromEntries((env.files[RUN].edges ?? [])
  .filter((e) => e.type === "reference" && e.targetFile).map((e) => [e.source, e.qualifiedTarget]));
const attribute = (label) => {
  const n = thread.nodes.find((x) => x.label === label);
  assert.ok(n, `the thread has ${label}`);
  return attributeBoundary({
    language: "python", label: n.label, kind: n.kind, qualifiedTarget: n.qualifiedTarget ?? null,
    effectKind: n.effectKind ?? null, file: RUN, irNodeId: n.irNodeId,
    imports: stack.importsByFile[RUN], locals: stack.localsByFile[RUN], stack,
  });
};

test("names a shim re-exports link to where they are defined, in every shim form", () => {
  const r = refs();
  assert.equal(r["module/main.fn/for@0/if@0/out_append.call/stem.call"], "src.shimpkg.textops:stem", "for _m in (a, b): globals().update(vars(_m))");
  assert.equal(r["module/main.fn/for@0/out_append.call/CODES_get.call/tidy.call"], "src.shimpkg.textops:tidy", "globals().update(vars(_impl))");
  assert.equal(r["module/main.fn/stash.call"], "src.shimpkg.readers:stash", "from m import * in a shim");
  const steps = thread.nodes.filter((n) => n.kind === "step").map((n) => n.label).sort();
  assert.deepEqual(steps, ["read", "stash", "stem", "tidy"]);
  assert.deepEqual([...thread.filesReached].sort(), ["src/shimpkg/readers.py", "src/shimpkg/textops.py", RUN]);
});

test("an import only a sys.path root finds is the project's module, for the linker and the stack index alike", () => {
  const stamped = env.files[RUN].nodes.filter((n) => n.resolvedModules).map((n) => Object.values(n.resolvedModules)[0]).sort();
  assert.deepEqual(stamped, ["src.shimpkg.compat", "src.shimpkg.compat", "src.shimpkg.legacy", "src.shimpkg.patterns", "src.shimpkg.patterns"]);
  assert.ok(!stack.tools.some((t) => t.tool === "shimpkg"), "not a third-party tool called shimpkg");
  assert.ok(stack.importsByFile[RUN].filter((b) => b.spec.startsWith("shimpkg")).every((b) => b.project));
  // the package's own absolute imports are found under the root the command added
  assert.ok(Object.values(env.files["src/shimpkg/compat.py"].nodes.find((n) => n.module === "shimpkg.patterns").resolvedModules ?? {}).includes("src.shimpkg.patterns"));
});

test("a one-call chain runs project code first: a class's own method, or the function", () => {
  const r = refs();
  assert.equal(r["module/main.fn/page.assign"], "src.shimpkg.readers:FolderReader.read", "compat.FolderReader(...).read(...)");
  assert.equal(r["module/main.fn/for@0/out_append.call@1/compat_stem_split.call"], "src.shimpkg.textops:stem", "compat.stem(name).split()");
  assert.equal(r["module/main.fn/compat_FolderReader_ping.call"], undefined, "ping is the base's: left a gap");
  assert.equal(attribute("compat.FolderReader().ping").projectModule, "shimpkg.compat", "still project code, unlinked");
});

test("a constant another file defines is read with that file's imports, and derives no effect", () => {
  const re = attribute("SPAN_RE.search");
  assert.equal(re.tool, "re");
  assert.equal(re.how, "local-binding");
  assert.equal(effectFromRole(re), null);
  assert.equal(attribute("CODES.get").how, "local-literal", "a dict literal, through its import");
  assert.equal(attribute("pat.CODES.items").how, "local-literal", "the same dict, through an imported module");
  const bound = stack.localsByFile[RUN].filter((b) => b.definedIn);
  assert.deepEqual(bound.map((b) => [b.name, b.definedIn]).sort(), [
    ["CODES", "src/shimpkg/patterns.py"], ["SPAN_RE", "src/shimpkg/patterns.py"], ["pat.CODES", "src/shimpkg/patterns.py"],
  ], "through the shim's re-import too, and only the module names the file uses");
});
