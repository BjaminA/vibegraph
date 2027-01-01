// A MODULE LOAD IS NOT A RUN, HOWEVER IT IS SPELLED (2026-12-10, a field
// review: a page's `import("./panel.js").then(m => m.mount(el, node))` drew the
// page running a command, and the panel as a program of its own: the callback's
// variable `node` read as the interpreter). Fixture
// test/fixtures/flow/load_demo: one page that loads a module in each spelling,
// a server that loads one script and spawns another, a Python check that does
// the same. Pinned: the calls on a loaded module stay in the loader's thread; a
// load never makes a file a program; a load that lands on a program says so;
// every real launch is still a run; what the code does not decide is refused.
//
//   npm run test:module-loads
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { discoverProject } from "../scripts/discover_project.mjs";
import { callsAround, decidingCall, loadsModule } from "../scripts/frontends/module_loads.mjs";
import { destructured, loadedCalls } from "../scripts/frontends/jsts/load_bindings.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { crossingHead } from "../src/server/thread_contract.ts";
import { fileOpOf } from "../src/server/file_ops.ts";

const ROOT = "test/fixtures/flow/load_demo";
let env, hops;
before(() => {
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  hops = buildCrossingIndex(env).all.filter((c) => c.kind === "command");
});

test("every spelling of a load keeps the call on the module in the loader's thread", () => {
  const page = env.threads.find((t) => t.entryPointId === "ui/index.html:module");
  assert.deepEqual([...page.filesReached].sort(), [
    "mods/bound.js", "mods/member.js", "mods/pair_a.js", "mods/pair_b.js", "mods/picked.js", "mods/then.js", "ui/index.html",
  ]);
  assert.equal(hops.some((h) => h.file === "ui/index.html"), false, "a page that loads modules runs no command");
});

test("a load makes no file a program, whatever its callback's variables are called", () => {
  assert.deepEqual(env.entryPoints.filter((e) => e.file.startsWith("mods/")), []);
  const jsts = (nodes) => ({ language: "jsts", nodes });
  const top = jsts([{ id: "module/go.call", type: "call", funcName: "go", args: [], parentId: null }]);
  const made = (call, language = "jsts") => discoverProject({ "a.js": { language, nodes: [{ id: "module/x.call", type: "call", parentId: null, line: 1, ...call }] }, "lib/x.js": top }, []).map((e) => e.file);
  assert.deepEqual(made({ funcName: "show", args: ['"lib/x.js"', "node"] }), [], "a variable named node after the path");
  assert.deepEqual(made({ funcName: "launch", args: ["node", '["lib/x.js"]'] }), ["lib/x.js"], "an interpreter before the script it runs");
  assert.deepEqual(made({ funcName: "launch", args: ['["node", "lib/x.js"]'] }), ["lib/x.js"]);
  assert.deepEqual(made({ funcName: "node", args: ["-e", "'\n import(\"lib/x.js\").then((m) => m.go())\n'"] }, "bash"), ["lib/x.js"], "a shell starts a process for it");
});

test("a load that lands on a program says it loads it; a launch beside it still runs", () => {
  assert.deepEqual(hops.map((h) => [h.file, h.path, h.fileOp ?? "runs", h.targets.length]).sort(), [
    ["py/check_job.py", "py/job.py", "load", 1],
    ["py/check_job.py", "py/nightly.py", "runs", 1],
    ["srv/main.mjs", "./job.cjs", "runs", 1], // require.resolve inside spawn only builds the path
    ["srv/main.mjs", "./tool.cjs", "load", 1],
  ]);
  const load = hops.find((h) => h.path === "py/job.py");
  assert.equal(crossingHead(load), "loads the module `py/job.py`");
});

test("the call nearest the path decides, whatever is around it", () => {
  const call = (funcName, ...args) => ({ type: "call", funcName, args });
  for (const n of [
    call('import("./x.js").then'), call('(await import("./x.js")).run'), call('require("./x.js")', "app"),
    call("Promise.all", '[import("./x.js")]'), call("lazy", '() => import("./x.js")'), call("app.use", '"/x"', 'require("./x.js")'),
    call("importScripts", '"./x.js"'), call("audioWorklet.addModule", '"./x.js"'), call("vi.importActual", '"./x.js"'),
    { type: "assignment", name: "view", callTarget: "lazy", preview: 'lazy(() => import("./x.js"))' },
  ]) assert.equal(loadsModule(n, "./x.js"), true, JSON.stringify(n));
  for (const n of [call("spawn", '"node"', '[require.resolve("./x.js")]'), call("fork", 'new URL("./x.js", import.meta.url)'), call("run", '"./x.js"')]) {
    assert.equal(loadsModule(n, "./x.js"), false, JSON.stringify(n));
  }
  assert.deepEqual(callsAround(call("a", 'b(c(1), d("./x.js"))'), "./x.js"), ["d", "b", "a"]);
  assert.equal(decidingCall(call("path.join", "ROOT", '"./x.js"'), "./x.js"), null, "a path alone: nothing decides");
  assert.equal(fileOpOf(call("vi.mock", '"./x.js"'), "./x.js", { shell: false, siblings: () => [] }), "name", "a test double stands in for it");
});

test("refused, never guessed: a rebound name, a shadowing parameter, a built path, a cut pattern", () => {
  const load = { id: "module/f.fn/m.assign", type: "assignment", name: "m", callTarget: "import", args: ['"./x.js"'] };
  const use = { id: "module/f.fn/m_go.call", type: "call", funcName: "m.go" };
  const f = { id: "module/f.fn", type: "function_def", params: [] };
  const reach = (nodes, node = use) => loadedCalls(nodes, (spec) => `at:${spec}`)(node);
  assert.deepEqual(reach([f, load, use]), { file: "at:./x.js", name: "go" });
  assert.equal(reach([f, load, { ...load, id: "module/f.fn/m.assign@1", callTarget: "other", args: [] }, use]), null, "bound twice");
  assert.equal(reach([f, { ...load, args: ["`./${name}.js`"] }, use]), null, "a path the code builds");
  const inner = { id: "module/f.fn/g.fn/m_go.call", type: "call", funcName: "m.go" };
  assert.deepEqual(reach([f, load, { id: "module/f.fn/g.fn", type: "function_def", params: [] }, inner], inner), { file: "at:./x.js", name: "go" }, "a closure sees it");
  assert.equal(reach([f, load, { id: "module/f.fn/g.fn", type: "function_def", params: ["m"] }, inner], inner), null, "an inner parameter hides it");
  const each = { id: "module/f.fn/each.call", type: "call", funcName: "list.map", callbackParams: [{ arg: 0, params: ["m"] }] };
  const inEach = { ...use, inCallback: [{ by: "list.map", arg: 0, call: each.id }] };
  assert.equal(reach([f, load, each, inEach], inEach), null, "another callback's own parameter hides it");
  assert.equal(destructured("{ mount, a: "), null, "a pattern the parser cut short");
  assert.deepEqual([...destructured("{ a, b: c, d = 1, ...rest }")], [["a", "a"], ["c", "b"], ["d", "d"]]);
});

test("an arrow with no parentheses keeps its parameter", () => {
  const then = env.files["ui/index.html"].nodes.find((n) => /mods\/then\.js/.test(n.funcName ?? "") && /\.then$/.test(n.funcName));
  assert.deepEqual(then.callbackParams, [{ arg: 0, params: ["m"] }]);
});
