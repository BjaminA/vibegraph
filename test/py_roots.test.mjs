// One Python import resolver, every lens reads it (2026-11-03, M-DECLARED.1).
//
// A field review on a Python research platform: 254 of 443 files edit
// sys.path and then import by bare name, and the tool's lenses disagreed about
// what those imports meant. The thread walker followed them; the layer census
// read them as third-party packages and proposed "the files in <dir>/ do not
// import one another", which was false; a module only a folder outside the
// repository could answer was filed as a third-party package; and
// `import pandas as pd, …` named a module "pandas as pd". The linker
// (scripts/cross_file_link.py + scripts/syspath_roots.py) now reads every
// spelling the review met and stamps its answer on the import node, and the
// linker's edges, the import graph, the stack index, the census and the run
// floor's import-time closure all give that one answer.
// Fixture test/fixtures/declared/roots_demo.
//
//   npm run test:py-roots
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { importGraph } from "../src/server/import_graph.ts";
import { moreCandidates } from "../src/server/census_more.ts";
import { pyImportNames, pyImportSpecs } from "../src/shared/py_imports.ts";
import { configRoots } from "../src/server/py_config_roots.ts";
import { importRootGaps, proposeImportRoots, pythonRootInputs } from "../src/server/import_roots.ts";
import { loadRegistry, saveRegistry, stateEntry, citeState } from "../src/server/stated_registry.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/declared/roots_demo");
const withCopy = (fn) => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-roots-"));
  try { cpSync(FIXTURE, tmp, { recursive: true }); return fn(tmp); } finally { rmSync(tmp, { recursive: true, force: true }); }
};
const linkedIn = (e, file) => new Set((e.files[file]?.edges ?? []).filter((x) => x.type === "reference" && x.targetFile).map((x) => x.targetFile));

let env, stack, graph;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope;
  stack = buildStackIndex(env, FIXTURE);
  graph = importGraph(env.files);
});

const linked = (file) => new Set((env.files[file]?.edges ?? []).filter((e) => e.type === "reference" && e.targetFile).map((e) => e.targetFile));
const imported = (file) => new Set(graph.filter((e) => e.from === file && e.to).map((e) => e.to));
const python = (code, input) => {
  const r = spawnSync("python3", ["-c", code], { cwd: join(ROOT, "scripts"), input, encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

// what each file reaches only through a sys.path edit (or a script's folder)
const IMPORTS = [
  ["tools/run_report.py", "lib/fmt.py"], // Path(__file__).resolve().parents[1] / "lib"
  ["jobs/a/job_one.py", "jobs/shared/helpers.py"], // a loop over paths, HERE.parent / "shared"
  ["jobs/a/job_one.py", "lib/fmt.py"], // the same loop, HERE.parents[1] / "lib"
  ["jobs/a/job_two.py", "jobs/a/_common.py"], // a script's sibling
  ["jobs/a/job_two.py", "lib/fmt.py"], // in a function, a sibling module's constant: CM.REPO / "lib"
  ["jobs/b/job_three.py", "jobs/shared/helpers.py"], // sys.path[:0] = [os.path.join(os.path.dirname(...), "shared")]
  ["analysis/pairs/backtest.py", "analysis/pairs/stats.py"], // two roots answer `pairs`; one holds the importer
];
// of those, the ones a CALL then links through
const CALLS = IMPORTS.filter(([f]) => f !== "jobs/a/job_two.py" || true).filter(([, t]) => t !== "jobs/a/_common.py");

test("every sys.path spelling the review met is read: a loop, steps on a bound name, .parents[k], os.path, a slice, a constant in another module", () => {
  for (const [from, to] of CALLS) assert.ok(linked(from).has(to), `${from} links into ${to}`);
  const edits = python(
    "import json,sys; from syspath_roots import syspath_edits; d=json.load(sys.stdin); print(json.dumps({f: syspath_edits(d[f], f) for f in d}))",
    JSON.stringify({ "jobs/a/job_two.py": env.files["jobs/a/job_two.py"], "vendor/diag.py": env.files["vendor/diag.py"] }),
  );
  assert.equal(edits["jobs/a/job_two.py"][0].when, "function", "an edit inside a function is read, and said to be one");
  assert.deepEqual(edits["vendor/diag.py"].map((e) => e.outside), ["/opt/outside/checkout"], "a folder outside the project is kept as one");
});

test("ONE answer: the import graph, the stack index and the linker agree on every import", () => {
  for (const [from, to] of IMPORTS) assert.ok(imported(from).has(to), `the import graph takes ${from} into ${to}`);
  const local = new Set(["fmt", "helpers", "_common", "_paths", "pairs", "stats"]);
  const asTools = stack.tools.map((t) => t.tool).filter((t) => local.has(t));
  assert.deepEqual(asTools, [], "no project module reads as a tool");
  const fmt = stack.importsByFile["jobs/a/job_one.py"].find((b) => b.spec === "fmt");
  assert.equal(fmt?.project, true, "the stack index binds the name to project code");
});

// 2026-11-19: the census proposes no `layer` rules any more (census_more.ts), so
// this now passes by construction. Kept: it fails if a layer census returns.
test("the census proposes no false 'do not import one another' for a folder that imports itself through sys.path", () => {
  const cands = moreCandidates(env.files);
  assert.ok(!cands.some((c) => c.text.startsWith("The files in jobs/a/ do not import one another")), cands.map((c) => c.text).join("\n"));
  for (const c of cands) {
    const may = c.check?.mayImport ?? [];
    for (const m of ["fmt", "helpers", "_common", "pairs"]) assert.ok(!may.includes(m), `${c.text}: ${m} is project code, not a package`);
  }
});

test("a module only a folder outside the project answers is out-of-tree, not a third-party package; a known package stays third-party", () => {
  const model = stack.tools.find((t) => t.tool === "model");
  assert.equal(model?.origin, "out-of-tree");
  assert.equal(model?.outOfTreeAt, "/opt/outside/checkout");
  assert.equal(stack.tools.find((t) => t.tool === "numpy")?.origin, "third-party", "a table that knows the name wins");
  assert.equal(graph.find((e) => e.from === "vendor/diag.py" && e.spec === "model.core")?.outOfTree, "/opt/outside/checkout");
});

test("an aliased multi-import names its modules, never 'pandas as pd'", () => {
  const node = env.files["multi.py"].nodes.find((n) => n.type === "import");
  assert.deepEqual(pyImportSpecs(node), ["pandas", "json", "os"]);
  assert.deepEqual(pyImportNames(node).map((x) => x.binding), ["pd", "js", "os"]);
  assert.ok(!stack.tools.some((t) => t.tool.includes(" as ")), "no tool is named with its alias");
  assert.deepEqual(graph.filter((e) => e.from === "multi.py").map((e) => e.spec).sort(), ["json", "os", "pandas"]);
});

test("the run floor's import-time closure follows the same answer", () => {
  const reach = python(
    "import json,sys; from scan_effects import import_time_files; d=json.load(sys.stdin); print(json.dumps({f: import_time_files(d, f) for f in ['jobs/a/job_one.py','jobs/b/job_three.py','analysis/pairs/backtest.py']}))",
    JSON.stringify(env.files),
  );
  assert.ok(reach["jobs/a/job_one.py"].includes("lib/fmt.py"));
  assert.ok(reach["jobs/a/job_one.py"].includes("jobs/shared/helpers.py"));
  assert.ok(reach["jobs/b/job_three.py"].includes("jobs/shared/helpers.py"));
  assert.ok(reach["analysis/pairs/backtest.py"].includes("analysis/pairs/stats.py"));
});

// ── M-DECLARED.1b: roots the code does not show ────────────────────────

test("the configuration's roots count: pytest's pythonpath and a launcher's PYTHONPATH, each cited", () => {
  assert.ok(imported("tests/test_textkit.py").has("src/textkit.py"), "pyproject's pythonpath puts src/ on the path");
  assert.ok(imported("checks/check.py").has("labs/lab_core.py"), "ops/nightly.sh runs it with PYTHONPATH=labs");
  const roots = configRoots(FIXTURE, Object.keys(env.files));
  assert.deepEqual(roots.map((r) => r.dir).sort(), ["labs", "src"]);
  assert.match(roots.find((r) => r.dir === "src").source, /^pyproject\.toml:\d+$/);
  assert.match(roots.find((r) => r.dir === "labs").source, /^ops\/nightly\.sh:\d+$/);
});

test("an import only one folder answers is a PROPOSAL, never a resolution; a model's proposal counts for nothing; a person's root resolves it", () => {
  const gaps = importRootGaps(env.files, () => false);
  const etl = gaps.find((g) => g.modules.includes("cleaning"));
  assert.equal(etl?.folder, "etl");
  assert.equal(gaps.find((g) => g.modules.includes("evalkit"))?.folder, null, "no project folder holds evalkit");
  assert.ok(!imported("notebooks/explore.py").has("etl/cleaning.py"), "unresolved until someone says so");
  const [p] = proposeImportRoots([etl]);
  assert.deepEqual([p.id, p.status, p.by, p.what], ["root:etl", "proposed", "facts", { dir: "etl" }]);

  withCopy((tmp) => {
    // a model's proposal reaches nothing
    let t = stateEntry(tmp, loadRegistry(tmp, "import-roots"), { id: "root:etl", what: { dir: "etl" }, cite: ["notebooks/explore.py:2"] }, "agent").table;
    saveRegistry(tmp, t);
    let e = buildPolyglotEnvelope(tmp, { skipSystem: true }).envelope;
    assert.ok(!importGraph(e.files).some((x) => x.from === "notebooks/explore.py" && x.to === "etl/cleaning.py"), "a proposal is not a resolution");
    // a person agrees it (through the inbox, as the pane would) and the linker reads it
    const items = buildInbox(tmp).filter((i) => i.kind === "registry");
    assert.deepEqual(items.map((i) => i.id), ["registry:import-roots:root:etl"]);
    assert.equal(decideInbox(tmp, items[0].id, "agree", { who: "a person", via: "test" }).ok, true);
    e = buildPolyglotEnvelope(tmp, { skipSystem: true }).envelope;
    assert.ok(importGraph(e.files).some((x) => x.from === "notebooks/explore.py" && x.to === "etl/cleaning.py"), "an agreed root resolves it");
    assert.ok([...linkedIn(e, "notebooks/explore.py")].includes("etl/cleaning.py"), "and the linker follows the call");
  });
});

test("a person's out-of-tree root makes its modules out-of-tree source, not a third-party package", () => {
  withCopy((tmp) => {
    const r = stateEntry(tmp, loadRegistry(tmp, "import-roots"), { id: "outside:evalkit", what: { outOfTree: "/srv/evalkit", modules: ["evalkit"] }, cite: ["vendor/remote_eval.py:2"], why: "the deployment mounts it" }, "human");
    assert.equal(r.entry.status, "ratified", "a person's statement lands agreed");
    saveRegistry(tmp, r.table);
    const e = buildPolyglotEnvelope(tmp, { skipSystem: true }).envelope;
    const t = buildStackIndex(e, tmp).tools.find((x) => x.tool === "evalkit");
    assert.deepEqual([t?.origin, t?.outOfTreeAt], ["out-of-tree", "/srv/evalkit"]);
  });
});

test("an entry's cited line that changes makes it STALE; a cite that names no line is refused; the person's steps are refused under Claude Code", () => {
  withCopy((tmp) => {
    const r = stateEntry(tmp, loadRegistry(tmp, "import-roots"), { id: "root:etl", what: { dir: "etl" }, cite: ["notebooks/explore.py:2"] }, "agent");
    assert.deepEqual(citeState(tmp, r.entry), { stale: [], gone: [] });
    writeFileSync(join(tmp, "notebooks/explore.py"), readFileSync(join(tmp, "notebooks/explore.py"), "utf-8").replace("import cleaning", "import cleaning as C"));
    assert.deepEqual(citeState(tmp, r.entry).stale, ["notebooks/explore.py:2"]);
    assert.match(stateEntry(tmp, loadRegistry(tmp, "import-roots"), { id: "root:x", what: { dir: "etl" }, cite: ["notebooks/explore.py:999"] }, "agent").error, /not in the project/);
    assert.match(stateEntry(tmp, loadRegistry(tmp, "import-roots"), { id: "root:y", what: { dir: "../up" }, cite: ["notebooks/explore.py:2"] }, "agent").error, /relative to the project root/);
  });
  for (const sub of ["agree", "reject", "remove"]) assert.equal(personOnlyStep("import-roots", [sub, "root:etl"]), `import-roots ${sub}`);
  assert.equal(personOnlyStep("import-roots", ["propose"]), null, "proposing is anyone's");
});

// ── h009: the build backend's package folder ──────────────────────────────
const SRC = join(ROOT, "test/fixtures/declared/srclayout_demo");
const srcCopy = (edit, fn) => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-src-"));
  try { cpSync(SRC, tmp, { recursive: true }); edit(tmp); return fn(tmp); } finally { rmSync(tmp, { recursive: true, force: true }); }
};

test("a src layout is a root: a test reaches the package through its installed name, and its thread walks the module", () => {
  const e = buildPolyglotEnvelope(SRC, { skipSystem: true }).envelope;
  const into = linkedIn(e, "tests/test_core.py");
  assert.ok(into.has("src/widget/core.py"), `import widget and from widget.core link into the package: ${[...into]}`);
  const t = e.threads.find((x) => x.entryPointId === "tests/test_core.py:test_gizmo");
  assert.ok(t?.filesReached?.includes("src/widget/core.py"), "the test's thread walks core.py");
  const [r] = configRoots(SRC, Object.keys(e.files));
  assert.equal(r.dir, "src");
  assert.match(r.source, /^pyproject\.toml:\d+ \(src layout, the build backend's default\)$/, "flit names the module only: the default is said as the default");
});

test("a src root is read where the manifest says it, and never invented without a manifest or for a src that is a package", () => {
  srcCopy((d) => writeFileSync(join(d, "pyproject.toml"), '[build-system]\nbuild-backend = "hatchling.build"\n\n[tool.hatch.build.targets.wheel]\npackages = ["src/widget"]\n'), (d) => {
    assert.deepEqual(configRoots(d, []).map((r) => [r.dir, r.source]), [["src", "pyproject.toml:5"]], "hatch's packages line, cited");
  });
  srcCopy((d) => { writeFileSync(join(d, "pyproject.toml"), "[project]\nname = \"widget\"\n"); writeFileSync(join(d, "setup.cfg"), "[options]\npackage_dir =\n    =src\n[options.packages.find]\nwhere = src\n"); }, (d) => {
    assert.deepEqual(configRoots(d, []).map((r) => [r.dir, r.source]), [["src", "setup.cfg:5"]], "setup.cfg's where line");
  });
  srcCopy((d) => rmSync(join(d, "pyproject.toml")), (d) => {
    assert.deepEqual(configRoots(d, []), [], "no manifest, no package to install: src is only a folder");
    assert.ok(!linkedIn(buildPolyglotEnvelope(d, { skipSystem: true }).envelope, "tests/test_core.py").has("src/widget/core.py"));
  });
  srcCopy((d) => writeFileSync(join(d, "src", "__init__.py"), ""), (d) => {
    assert.deepEqual(configRoots(d, []), [], "a src that is itself a package is imported as src");
  });
});

// 2026-12-21: the server links ABSOLUTE keys, the CLI relative ones. The
// sys.path readers took a file folder from its key, so on the server a root
// read as an absolute dotted path, matched no module, and every import a
// sys.path edit answers was unlinked in the live views (and listed as a
// missing package). The same fixture, linked the server way, must give the
// same stamps; edges keep the caller keys.
test("linked with absolute keys, as the server does, every sys.path stamp matches the relative link", () => {
  const rels = Object.keys(env.files).filter((f) => f.endsWith(".py"));
  const parse = spawnSync("python3", [join(ROOT, "scripts", "parse_cst.py"), "--batch"], {
    encoding: "utf-8", maxBuffer: 1 << 28,
    input: rels.map((f) => `${join(FIXTURE, f)}\t${env.files[f].modulePath ?? ""}`).join("\n") + "\n",
  });
  assert.equal(parse.status, 0, parse.stderr);
  const absFiles = JSON.parse(parse.stdout).files;
  const r = spawnSync("python3", [join(ROOT, "scripts", "cross_file_link.py")], {
    encoding: "utf-8", maxBuffer: 1 << 28, input: JSON.stringify({ files: absFiles, projectRoot: FIXTURE, ...pythonRootInputs(FIXTURE, Object.keys(env.files).map((f) => join(FIXTURE, f))) }),
  });
  assert.equal(r.status, 0, r.stderr);
  const linked = JSON.parse(r.stdout).files;
  const stamps = (files, key) => Object.fromEntries(Object.entries(files)
    .map(([f, ir]) => [key(f), (ir.nodes ?? []).filter((n) => n.resolvedModules).map((n) => n.resolvedModules)])
    .filter(([, s]) => s.length));
  const relStamps = stamps(env.files, (f) => f);
  assert.ok(Object.keys(relStamps).length >= 5, "the fixture has sys.path imports to compare");
  assert.deepEqual(stamps(linked, (f) => f.slice(FIXTURE.length + 1)), relStamps);
  const targets = Object.values(linked).flatMap((ir) => ir.edges ?? []).map((e) => e.targetFile).filter(Boolean);
  assert.ok(targets.length && targets.every((t) => t.startsWith(FIXTURE + "/")), "edges keep the absolute keys they were given");
});
