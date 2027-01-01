// The GDScript frontend (2026-12-29, prompt 2; stage A: files and references,
// stage B: calls through written types, signals connected in code, await).
// The fixture is a made-up project with one case for each link:
//   test/fixtures/gdscript/lantern_demo
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { snapshots } from "../scripts/regen_gdscript.mjs";
import { linkFiles } from "../scripts/frontends/gdscript/link_gdscript.mjs";
import { affectedTests } from "../src/shared/test_reach.ts";
import { testCommands, commandLine } from "../src/server/test_commands.ts";
import { computeReachability } from "../src/server/reachability.ts";
import { ledgerInWords } from "../src/shared/coverage_ledger.ts";
import { importGraph } from "../src/server/import_graph.ts";
import { buildStackIndex } from "../src/server/stack.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/gdscript/lantern_demo");
const snap = snapshots(FIXTURE);
const env = snap.built.envelope;

/** What a call named `callee` in `file` ended as: "file::id", or its gap. */
function outcome(file, callee) {
  const ir = env.files[file];
  const n = ir.nodes.find((x) => (x.funcName ?? x.callTarget) === callee);
  assert.ok(n, `${file} has no call ${callee}`);
  const e = ir.edges.find((x) => x.type === "reference" && x.source === n.id);
  assert.ok(!(e && n.unlinked), `${callee} is both linked and a gap`);
  return e ? `${e.targetFile ?? file}::${e.target}` : n.unlinked;
}
const importsOf = (file) => env.files[file].nodes.filter((n) => n.type === "import_from").map((n) => n.aliasTarget);

test("the snapshots are what the pipeline makes (regen: scripts/regen_gdscript.sh)", () => {
  assert.deepEqual(snap.built.parseErrors, {});
  assert.equal(snap.ir, readFileSync(`${FIXTURE}.ir.json`, "utf-8"));
  assert.equal(snap.threads, readFileSync(`${FIXTURE}.threads.json`, "utf-8"));
});

test("functions, the class, signals and constants are nodes", () => {
  const of = (f) => env.files[f].nodes;
  const lamp = of("lamps/lamp.gd").find((n) => n.scriptClass);
  assert.deepEqual([lamp.type, lamp.name, lamp.className], ["class_def", "Lamp", true]);
  assert.ok(of("lamps/lamp.gd").some((n) => n.type === "function_def" && n.name === "make" && n.isStatic));
  assert.deepEqual(of("core/weather.gd").filter((n) => n.declares).map((n) => n.declares).sort(), ["const", "signal", "var"].filter((d) => of("core/weather.gd").some((n) => n.declares === d)).sort());
  assert.ok(of("core/weather.gd").some((n) => n.declares === "signal"));
  assert.ok(of("core/weather.gd").some((n) => n.declares === "const"));
});

test("each file link: preload, load, extends by path and by class_name, autoload, main scene, scene script", () => {
  assert.ok(importsOf("core/keeper.gd").includes("lamps/storm_lamp.gd"), "preload");
  assert.ok(importsOf("core/keeper.gd").includes("core/tables.gd"), "load");
  assert.ok(importsOf("lamps/storm_lamp.gd").includes("lamps/lamp.gd"), "extends by path");
  assert.ok(importsOf("lamps/signal_lamp.gd").includes("lamps/lamp.gd"), "extends by class_name");
  assert.ok(importsOf("core/keeper.gd").includes("core/weather.gd"), "an autoload used by its name");
  assert.deepEqual(importsOf("project.godot").sort(), ["core/weather.gd", "scenes/harbour.tscn"]);
  assert.deepEqual(importsOf("scenes/harbour.tscn"), ["core/keeper.gd"]);
  assert.ok(importGraph(env.files).filter((e) => env.files[e.from].language === "gdscript").every((e) => e.to), "none unresolved, none external");
});

test("calls: linked where the source says where, and a gap with its reason where it does not", () => {
  assert.equal(outcome("core/keeper.gd", "Weather.is_calm"), "core/weather.gd::module/is_calm.fn");
  assert.equal(outcome("core/keeper.gd", "StormLamp.new"), "lamps/storm_lamp.gd::module/storm_lamp.class");
  assert.equal(outcome("lamps/signal_lamp.gd", "light"), "lamps/lamp.gd::module/light.fn", "inherited");
  assert.equal(outcome("tests/unit/test_lamp.gd", "Lamp.make"), "lamps/lamp.gd::module/make.fn");
  assert.equal(outcome("core/keeper.gd", "print"), "engine");
  assert.equal(outcome("core/keeper.gd", "lamp.light"), "receiver-untyped", "Lamp defines light, and it is still not guessed");
  assert.equal(outcome("core/keeper.gd", "node.shutter"), "receiver-wider");
  assert.equal(outcome("lamps/lamp.gd", "cost"), "overridden");
  assert.equal(outcome("tests/unit/test_lamp.gd", "tables.price"), "receiver-untyped", "a loaded script is not a written type");
});

test("a call through a written type links; without one it stays a gap", () => {
  const at = (callee) => outcome("core/watch.gd", callee);
  const inFn = (fn, callee) => {
    const ir = env.files["core/watch.gd"];
    const n = ir.nodes.find((x) => x.id.startsWith(`module/${fn}.fn/`) && (x.funcName ?? x.callTarget) === callee);
    return ir.edges.find((e) => e.type === "reference" && e.source === n.id)?.target ?? n.unlinked;
  };
  assert.equal(inFn("check", "lamp.light"), "module/light.fn", "a typed parameter");
  assert.equal(inFn("dark", "lamp.light"), "module/light.fn", "`not lamp.light()` is a call on lamp");
  assert.equal(inFn("fresh", "lamp.light"), "module/light.fn", "`:=` from a declared return");
  assert.equal(at("spare.burn"), "lamps/lamp.gd::module/burn.fn", "a typed member");
  assert.equal(at("self.spare.burn"), "lamps/lamp.gd::module/burn.fn");
  assert.equal(at("row[0].flash"), "lamps/signal_lamp.gd::module/flash.fn", "an element of Array[SignalLamp]");
  assert.equal(at("lamp.flash"), "lamps/signal_lamp.gd::module/flash.fn", "a loop over it");
  assert.equal(outcome("tests/unit/test_lamp.gd", "SignalLamp.new().flash"), "lamps/signal_lamp.gd::module/flash.fn", "made on the spot");
  assert.equal(at("lamp.cost"), "overridden", "the storm lamp has its own cost");
  assert.equal(at("racks[name].burn"), "receiver-expression", "an untyped dictionary says nothing");
});

test("a connected signal's handler is a call that runs later; an awaited call links", () => {
  const ir = env.files["core/watch.gd"];
  const handlers = ir.nodes.filter((n) => n.onSignal);
  assert.deepEqual(handlers.map((n) => {
    const e = ir.edges.find((x) => x.type === "reference" && x.source === n.id);
    return [n.line, `${e.targetFile ?? "core/watch.gd"}::${e.target}`, n.inCallback[0].runs];
  }), [
    [53, "core/watch.gd::module/on_bell.fn", "later"],
    [54, "core/watch.gd::module/on_named_bell.fn", "later"],
    [55, "lamps/lamp.gd::module/light.fn", "later"],
  ], "by name, bound, and on another object; a Callable held in a variable names none");
  assert.equal(outcome("core/watch.gd", "settle"), "core/watch.gd::module/settle.fn");
  const isAsync = Object.fromEntries(ir.nodes.filter((n) => n.type === "function_def").map((n) => [n.name, n.isAsync]));
  assert.deepEqual([isAsync._ready, isAsync.settle, isAsync.check], [true, true, false]);
});

test("a handler's edge in a thread is marked as run later", () => {
  const r = spawnSync("python3", [join(ROOT, "scripts/extract_thread.py"), "--seed-file", "core/watch.gd", "--seed-id", "module/_ready.fn"], { input: JSON.stringify({ files: env.files }), encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  const t = JSON.parse(r.stdout);
  const into = (fn) => t.edges.filter((e) => e.to === `core/watch.gd:${fn}`);
  assert.ok(into("on_bell").length && into("on_bell").every((e) => e.deferred), "on_bell runs when the signal fires");
  assert.ok(into("settle").length && into("settle").every((e) => !e.deferred), "settle runs now");
});

test("linking again changes nothing", () => {
  const files = JSON.parse(snap.ir);
  assert.deepEqual(linkFiles(structuredClone(files)), files);
});

test("entry points: the main scene, the autoload, each unit test and each test scene", () => {
  assert.deepEqual(env.entryPoints.filter((e) => env.files[e.file].language === "gdscript").map((e) => `${e.id} ${e.kind} ${e.framework}`).sort(), [
    "project.godot:Weather cli godot",
    "scenes/harbour.tscn:module cli godot",
    "tests/smoke/night.tscn:module test godot-scene",
    "tests/unit/test_calm.gd:test_calm_is_the_start test godot-unit",
    "tests/unit/test_lamp.gd:test_a_full_lamp_lights test godot-unit",
    "tests/unit/test_lamp.gd:test_prices test godot-unit",
    "tests/unit/test_watch.gd:test_check test godot-unit",
  ]);
});

test("affected names the tests that reach a changed file, by call or by load, and the command", () => {
  const ask = (f) => affectedTests(env.threads, env.entryPoints, [f], env.files);
  const lamp = ask("lamps/lamp.gd");
  assert.deepEqual(lamp.map((t) => [t.entryPointId, !!t.loads]), [
    ["tests/smoke/night.tscn:module", true],
    ["tests/unit/test_lamp.gd:test_a_full_lamp_lights", false],
    ["tests/unit/test_lamp.gd:test_prices", true],
    ["tests/unit/test_watch.gd:test_check", false],
  ]);
  assert.deepEqual(ask("core/tables.gd").map((t) => t.file), ["tests/smoke/night.tscn", "tests/unit/test_lamp.gd", "tests/unit/test_lamp.gd"]);
  const { commands } = testCommands(FIXTURE, lamp, env.entryPoints, env.files);
  assert.deepEqual(commands.map(commandLine), ["python3 tools/check.py --only night", "python3 tools/check.py --only test_lamp", "python3 tools/check.py --only test_watch"]);
});

test("no runner script → no command, with the reason", () => {
  const files = { ...env.files };
  delete files["tools/check.py"];
  const r = testCommands(FIXTURE, [{ entryPointId: "x", file: "tests/unit/test_calm.gd" }], [], files).runs.get("x");
  assert.equal(r.run, null);
  assert.match(r.runReason, /Godot has no test runner of its own/);
});

test("reachability: a function a gap may reach is not called dead", () => {
  const why = Object.fromEntries(computeReachability(env, { root: FIXTURE }).unreached.map((u) => [`${u.file}:${u.name}`, u.reason]));
  assert.equal(why["core/tables.gd:price"], "named-not-linked", "keeper calls tables.price() on a value with no written type");
  assert.equal(why["lamps/storm_lamp.gd:bolt"], "named-not-linked", "called from shutter, which a gap may reach");
  assert.equal(why["lamps/lamp.gd:light"], undefined, "a test reaches it through a typed parameter");
  assert.equal(why["core/keeper.gd:close"], "never-named");
});

test("the coverage page counts the calls and says each gap", () => {
  const words = ledgerInWords(snap.built.ledger).join("\n");
  assert.match(words, /\*\*Calls in gdscript\*\* \(53\): 26 linked .*, 20 into the engine .*, 7 not answered/);
  assert.match(words, /Signals: 4 connect\(\) calls, 3 linked/);
  assert.match(words, /- 3 on a value with no written type/);
});

test("a res:// path is never a tool", () => {
  const tools = buildStackIndex({ files: env.files, threads: env.threads, entryPoints: env.entryPoints }).tools.map((t) => t.tool);
  assert.ok(!tools.some((t) => /res:|\.gd|\.tscn/.test(t)), tools.join());
});
