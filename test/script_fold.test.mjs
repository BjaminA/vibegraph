// SCRIPT PATHS A CALL BUILDS (2026-10-30, a field review's §3.5.1): a name
// joined to a folder inside a helper (`sh([sys.executable, f"tools/{tool}"])`
// fed from a tuple, a loop or a caller's literal) is folded into the path it
// builds before it is matched, so the hop names one file; the caller's bare
// basename, which two files share, is consumed rather than matched alone.
// Pinned against test/fixtures/flow/fold_demo, where every tool's basename is
// shared with a decoy in legacy/ or old/.
//
//   npm run test:script-fold
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { foldContext, foldText, foldedLiterals } from "../scripts/frontends/script_fold.mjs";
import { nodeScriptRefs } from "../scripts/frontends/script_refs.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/flow/fold_demo");

let env, hops;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE).envelope;
  hops = buildCrossingIndex(env).all.filter((c) => c.kind === "command");
});
const hop = (file, path) => hops.filter((c) => c.file === file && c.path === path);

test("python: an f-string fed by a loop, os.path.join fed by a caller, Path / str — each one exact file", () => {
  for (const [path, node] of [
    ["tools/fetch.py", "module/main.fn/for@0/sh.call"],
    ["tools/export.py", "module/main.fn/for@0/sh.call"],
    ["tools/report.py", "module/run_one.fn/sh.call"],
    ["tools/sync.py", "module/main.fn/sh.call"],
  ]) {
    const got = hop("ci.py", path);
    assert.equal(got.length, 1, `one hop to ${path}`);
    assert.equal(got[0].nodeId, node);
    assert.equal(got[0].confidence, "path");
    assert.deepEqual(got[0].targets.map((t) => t.file ?? t.entryPointId), [`${path}:module`]);
  }
  assert.equal(hops.filter((c) => c.confidence === "ambiguous").length, 0, "no basename matched two files");
});

test("what folded is consumed: the caller's basename and the path's pieces make no hop of their own", () => {
  const ci = hops.filter((c) => c.file === "ci.py").map((c) => c.path).sort();
  assert.deepEqual(ci, ["tools/export.py", "tools/fetch.py", "tools/report.py", "tools/sync.py"]);
  // `run_one("report.py")` fed the parameter, `"sync.py"` was a piece of `Path("tools") / "sync.py"`
  assert.equal(hops.some((c) => c.path === "report.py" || c.path === "sync.py"), false);
});

test("javascript: a template and a `+` fed by a module constant, the constant itself consumed", () => {
  const run = hops.filter((c) => c.file === "ops/run.mjs");
  assert.deepEqual(run.map((c) => [c.nodeId, c.path, c.confidence]).sort(), [
    ["module/main.fn/spawnSync.call", "scripts/build.mjs", "path"],
    ["module/runJob.fn/spawnSync.call", "scripts/build.mjs", "path"],
  ]);
  assert.equal(run.some((c) => c.nodeId === "module/JOB.assign"), false, "JOB = \"build.mjs\" fed the folds");
});

test("discovery: a folded path is run, so the named tool is an entry and its decoy is not", () => {
  const byFile = new Map(env.entryPoints.map((e) => [e.file, e]));
  for (const f of ["tools/fetch.py", "tools/export.py", "tools/report.py", "tools/sync.py"]) {
    assert.equal(byFile.get(f)?.framework, "command", `${f} is run as a command`);
  }
  for (const f of ["legacy/fetch.py", "legacy/report.py", "legacy/sync.py"]) assert.equal(byFile.has(f), false, `${f} is named by nothing`);
});

test("a name that folds to nothing leaves the text as it was; the product is capped", () => {
  const files = {
    "a.py": { nodes: [
      { id: "module/f.fn", type: "function_def", name: "f", params: ["x"], parentId: null },
      { id: "module/f.fn/run.call", type: "call", funcName: "run", args: ['f"bin/{x}.sh"'], parentId: "module/f.fn" },
    ] },
  };
  const ctx = foldContext(files);
  const node = files["a.py"].nodes[1];
  assert.deepEqual(foldText(ctx, "a.py", node, node.args[0]).values, [], "no caller, no default: nothing to fold");
  assert.equal(foldedLiterals(ctx, "a.py", node), null);
  // unchanged from before the fold: the raw text is still read as it was
  assert.deepEqual(nodeScriptRefs(node, null), nodeScriptRefs(node));
  // thirteen callers × one placeholder: at most twelve paths
  const many = { "b.py": { nodes: [
    { id: "module/g.fn", type: "function_def", name: "g", params: ["n"], parentId: null },
    { id: "module/g.fn/run.call", type: "call", funcName: "run", args: ['f"t/{n}.py"'], parentId: "module/g.fn" },
    ...Array.from({ length: 13 }, (_, i) => ({ id: `module/g@${i}.call`, type: "call", funcName: "g", args: [`"x${i}"`], parentId: null })),
  ] } };
  const c2 = foldContext(many);
  assert.equal(foldText(c2, "b.py", many["b.py"].nodes[1], 'f"t/{n}.py"').values.length, 12);
});
