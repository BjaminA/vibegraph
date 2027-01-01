// The envelope cache (2026-09-28): check / affected / coverage / the hooks read
// the envelope through scripts/envelope_cache.mjs, which re-parses only what
// moved and re-extracts only the threads that walk it. The contract under
// test is that the answer never changes: after every kind of edit the cached
// envelope is deep-equal to a full build (system tier aside, which the cache
// does not build).
//
// This file is also run against the commit before the change it pins, on its
// own, so it imports only what existed there.
//
//   npm run test:envelope-cache
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildEnvelopeCached } from "../scripts/envelope_cache.mjs";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";

let root, cacheDir;
const saved = Object.fromEntries(["TMPDIR", "TMP", "TEMP"].map((k) => [k, process.env[k]]));
before(() => {
  const base = mkdtempSync(join(tmpdir(), "vg-envcache-"));
  // a build clears what killed runs left in the temporary folder: this one's only
  for (const k of Object.keys(saved)) process.env[k] = base;
  root = join(base, "fleet");
  cacheDir = join(base, "cache");
  cpSync("examples/fleet-telemetry", root, { recursive: true, filter: (p) => !p.includes("__pycache__") });
});
after(() => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(join(root, ".."), { recursive: true, force: true });
});

const fullBuilds = new Map();
/** A real full build of a project as it is on disk now. One per state: a second
 *  comparison with the same files, byte for byte, is given the same build. */
function fullBuildOf(dir) {
  const state = createHash("sha1").update(`${dir}\0${process.env.VG_TEST_THREADS ?? ""}\0`);
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => [join(e.parentPath, e.name), e.isFile()]);
  for (const [path, isFile] of entries.sort(([a], [b]) => (a < b ? -1 : 1))) {
    state.update(`${path}\0${isFile ? sha1(readFileSync(path)) : "folder"}\0`);
  }
  const key = state.digest("hex");
  if (!fullBuilds.has(key)) fullBuilds.set(key, buildPolyglotEnvelope(dir, { skipSystem: true }));
  return fullBuilds.get(key);
}

const cached = () => buildEnvelopeCached(root, { cacheDir });
const full = () => fullBuildOf(root).envelope;
const edit = (rel, find, repl) => {
  const p = join(root, rel);
  const s = readFileSync(p, "utf-8");
  assert.ok(s.includes(find), `${rel} contains ${find}`);
  writeFileSync(p, s.replace(find, repl));
};

test("cold, then a hit that reads back the same envelope", () => {
  const a = cached();
  assert.equal(a.cache.mode, "cold");
  assert.deepStrictEqual(a.envelope, full());
  const b = cached();
  assert.equal(b.cache.mode, "hit");
  assert.equal(b.cache.parsed, 0);
  assert.deepStrictEqual(b.envelope, a.envelope);
  assert.equal("system" in b.envelope, false, "the cache never claims a system tier it did not build");
});

test("a body edit re-parses one file and re-extracts only the threads that walk it", () => {
  edit("telemetry/alerts.py", "def recent_events(limit: int) -> list:\n", "def recent_events(limit: int) -> list:\n    limit = max(limit, 1)\n");
  const r = cached();
  assert.equal(r.cache.mode, "incremental");
  assert.equal(r.cache.parsed, 1);
  assert.ok(r.cache.extracted > 0 && r.cache.extracted < r.envelope.threads.length,
    `re-extracted ${r.cache.extracted} of ${r.envelope.threads.length}`);
  assert.deepStrictEqual(r.envelope, full());
});

test("a same-size edit is still seen (content hashes, not mtimes)", () => {
  edit("telemetry/alerts.py", "limit = max(limit, 1)", "limit = max(limit, 2)");
  const r = cached();
  assert.equal(r.cache.mode, "incremental");
  assert.equal(r.cache.parsed, 1);
  assert.deepStrictEqual(r.envelope, full());
});

// 2026-12-29: this used to re-extract EVERY thread. The extractor asks for a
// method only by the `module:Class.method` a walked file's edge names
// (scripts/envelope_threads.mjs), so a new method nobody calls reaches the
// threads that walk its file and no others.
test("a new Class.method re-extracts the threads that walk its file, and one that is called where it was missing", () => {
  appendFileSync(join(root, "telemetry/metrics_math.py"), "\n\nclass Window:\n    def width(self):\n        return 1\n");
  let r = cached();
  assert.ok(r.cache.extracted > 0 && r.cache.extracted < r.envelope.threads.length, `re-extracted ${r.cache.extracted} of ${r.envelope.threads.length}`);
  same(r.envelope, full());

  // a caller that walks to a method which does not exist yet, in a file it does not walk
  writeFileSync(join(root, "telemetry/test_window.py"), "from telemetry.metrics_math import Window\n\n\ndef test_height():\n    w = Window()\n    return w.height()\n");
  same(cached().envelope, full());
  edit("telemetry/metrics_math.py", "    def width(self):\n", "    def height(self):\n        return open('h').read()\n\n    def width(self):\n");
  r = cached();
  same(r.envelope, full());
  const t = r.envelope.threads.find((x) => x.seed.file === "telemetry/test_window.py");
  assert.ok(t.filesReached.includes("telemetry/metrics_math.py"), "the thread now walks into the method");
});

// 2026-12-29: a new file used to force a full rebuild,
// because the TypeScript parser probes the disk for what an alias names. Only
// that answer is recomputed now; what is global still rebuilds everything.
test("a new file costs its own parse; a tsconfig and manual seeds each force a full rebuild", () => {
  writeFileSync(join(root, "telemetry/extra.py"), "def extra():\n    return 1\n");
  let r = cached();
  assert.equal(r.cache.mode, "incremental");
  assert.equal(r.cache.parsed, 1);
  same(r.envelope, full());

  writeFileSync(join(root, "gateway/tsconfig.json"), '{ "compilerOptions": { "baseUrl": "." } }\n');
  r = cached();
  assert.equal(r.cache.mode, "full");
  assert.deepStrictEqual(r.envelope, full());

  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph/manual_seeds.json"), JSON.stringify({ seeds: [{ file: "telemetry/extra.py", irNodeId: "module/extra.fn" }] }));
  r = cached();
  assert.equal(r.cache.mode, "full");
  assert.ok(r.envelope.entryPoints.some((e) => e.file === "telemetry/extra.py"), "the named seed is an entry point");
  assert.deepStrictEqual(r.envelope, full());
  assert.equal(cached().cache.mode, "hit");
});

test("a TypeScript edit in a file several threads walk", () => {
  edit("gateway/format.ts", "export function", "// touched\nexport function");
  const r = cached();
  assert.equal(r.cache.mode, "incremental");
  assert.deepStrictEqual(r.envelope, full());
});

// ── the store (2026-10-20, scripts/envelope_store.mjs): one blob per parsed
// IR, linked IR and thread, named by the sha1 of its text, and a manifest ──
const blobs = () => new Set(readdirSync(join(cacheDir, "blobs")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)));
const manifest = () => JSON.parse(readFileSync(join(cacheDir, "meta.json"), "utf-8"));
const sha1 = (s) => createHash("sha1").update(s).digest("hex");
const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg ?? "byte for byte, key order included");

test("the stored envelope reads back byte for byte; every blob is named by its content and none is orphaned", () => {
  const r = cached();
  assert.equal(r.cache.mode, "hit");
  same(r.envelope, full());
  const m = manifest();
  const named = new Set([...Object.values(m.parsed).map((p) => p.blob), ...Object.values(m.files), ...m.threads, m.shell, ...Object.values(m.steps ?? {}).map((x) => x.blob)]);
  assert.deepEqual([...blobs()].sort(), [...named].sort(), "the folder holds exactly what the manifest names");
  for (const name of named) assert.equal(sha1(readFileSync(join(cacheDir, "blobs", `${name}.json`), "utf-8")), name);
});

test("an edit writes only what it changed: its parse, the linked files that moved, the threads re-extracted", () => {
  const before = blobs();
  const m0 = manifest();
  edit("telemetry/alerts.py", "limit = max(limit, 2)", "limit = max(limit, 3)");
  const r = cached();
  assert.equal(r.cache.mode, "incremental");
  same(r.envelope, full());
  const m1 = manifest();
  const newThreads = m1.threads.filter((b) => !m0.threads.includes(b));
  const allowed = new Set([
    m1.parsed["telemetry/alerts.py"].blob,
    ...Object.entries(m1.files).filter(([f, b]) => m0.files[f] !== b).map(([, b]) => b),
    ...newThreads,
    m1.shell,
    ...Object.values(m1.steps ?? {}).map((x) => x.blob),
  ]);
  for (const b of blobs()) if (!before.has(b)) assert.ok(allowed.has(b), `blob ${b} was written though nothing it holds changed`);
  assert.ok(newThreads.length <= r.cache.extracted, "a reused thread keeps its blob");
  assert.ok(newThreads.length < m1.threads.length, "the threads that do not walk the file are not written again");
});

test("a blob that is gone (pruned by a concurrent run, deleted by hand) costs a rebuild, never a partial envelope", () => {
  const m = manifest();
  rmSync(join(cacheDir, "blobs", `${m.threads[0]}.json`));
  rmSync(join(cacheDir, "blobs", `${Object.values(m.parsed)[0].blob}.json`), { force: true });
  const r = cached();
  same(r.envelope, full());
  assert.match(r.cache.reason, /could not be read/);
  assert.equal(cached().cache.mode, "hit", "and the store is whole again");
});

test("a version-1 cache (two whole-map files) is rebuilt and its files removed", () => {
  writeFileSync(join(cacheDir, "envelope.json"), "{}");
  writeFileSync(join(cacheDir, "parsed.json"), "{}");
  writeFileSync(join(cacheDir, "meta.json"), JSON.stringify({ ...manifest(), version: "1" }));
  const r = cached();
  assert.equal(r.cache.mode, "full");
  same(r.envelope, full());
  for (const f of ["envelope.json", "parsed.json"]) assert.equal(existsSync(join(cacheDir, f)), false, `${f} removed`);
});

// 2026-11-18 (found by bench h016 on pydantic-ai): a folder inside
// .github/workflows (GitHub's agentic workflows keep shared parts in one) was
// read as a file, and every cached load threw EISDIR: check, the hooks, export.
test("a folder inside .github/workflows is not read as a workflow", () => {
  mkdirSync(join(root, ".github", "workflows", "shared"), { recursive: true });
  writeFileSync(join(root, ".github", "workflows", "shared", "part.md"), "# a shared part\n");
  const r = cached();
  assert.ok(r.envelope.files, "the envelope loads");
});

// ── every language in one project (2026-12-29) ──
// What each path change costs, and that the answer is still a full build's.
const MIXED = {
  python: ["examples/fleet-telemetry/telemetry", "py/telemetry", "py/telemetry/fresh.py", "def fresh():\n    return 1\n"],
  jsts: ["test/fixtures/webstack/next_demo", "web", "web/lib/fresh.ts", "export function fresh() { return fetch('/x'); }\n"],
  bash: ["test/fixtures/bash/deploy_demo", "ops", "ops/fresh.sh", "#!/bin/bash\nfresh() { curl http://x; }\n"],
  cpp: ["test/fixtures/cpp/geometry_demo", "cpp", "cpp/fresh.cpp", "int fresh() { return 1; }\n"],
  rust: ["test/fixtures/rust/router_demo", "rs", "rs/src/fresh.rs", "pub fn fresh() -> i32 { 1 }\n"],
  sql: ["test/fixtures/sql/shop_schema", "db", "db/db/fresh.sql", "CREATE TABLE fresh (id int);\n"],
  gdscript: ["test/fixtures/gdscript/lantern_demo", "game", "game/lamps/fresh.gd", "extends Lamp\n\n\nfunc fresh() -> bool:\n\treturn light()\n"],
};
let mixed, mixedCache;
const copyOf = ([from, to], dir) => cpSync(from, join(dir, to), { recursive: true, filter: (p) => !/__pycache__|\.(ir|thread)\.json$/.test(p) });
before(() => {
  mixed = join(root, "..", "mixed");
  mixedCache = join(root, "..", "mixed-cache");
  for (const part of Object.values(MIXED)) copyOf(part, mixed);
  // a workspace whose app imports a package by name; the package has no source yet
  for (const [f, text] of Object.entries({
    "ws/package.json": '{ "name": "w", "workspaces": ["packages/*"] }\n', "ws/packages/rules/package.json": '{ "name": "@acme/rules" }\n',
    "ws/app/main.test.ts": 'import { classify } from "@acme/rules";\nimport { test } from "node:test";\ntest("t", () => { classify(1); });\n',
  })) { mkdirSync(join(mixed, f, ".."), { recursive: true }); writeFileSync(join(mixed, f), text); }
});
const build = () => buildEnvelopeCached(mixed, { cacheDir: mixedCache });
const fullMixed = () => fullBuildOf(mixed);
/** The same answer as a full build, ledger and folder counts included. */
function equalsFull(r) {
  const f = fullMixed();
  same(r.envelope, f.envelope);
  for (const k of ["parseErrors", "partialParses", "skippedDirs", "ledger", "unresolvedSeeds", "languages"]) same(r[k], f[k], k);
}
const put = (rel, text) => { mkdirSync(join(mixed, rel, ".."), { recursive: true }); writeFileSync(join(mixed, rel), text); };

test("a new document changes no parse and no thread", () => {
  equalsFull(build());
  put("notes/plan.md", "# A note\n");
  const r = build();
  assert.equal(r.cache.parsed, 0, r.cache.reason);
  assert.equal(r.cache.extracted, 0, r.cache.reason);
  equalsFull(r);
  assert.equal(build().cache.mode, "hit");
});

for (const [lang, [, , rel, text]] of Object.entries(MIXED)) {
  test(`a new source file parses only itself, and one removed parses nothing: ${lang}`, () => {
    build();
    put(rel, text);
    let r = build();
    assert.equal(r.cache.parsed, 1, r.cache.reason);
    assert.ok(r.cache.extracted < r.envelope.threads.length, `re-extracted ${r.cache.extracted} of ${r.envelope.threads.length}`);
    equalsFull(r);
    rmSync(join(mixed, rel));
    r = build();
    assert.equal(r.cache.parsed, 0, r.cache.reason);
    equalsFull(r);
  });
}

test("a file an alias now resolves to is stamped as a fresh parse stamps it", () => {
  build();
  const target = (file, module) => build().envelope.files[file].nodes.find((n) => n.module === module)?.aliasTarget;
  assert.equal(target("web/app/api/orders/route.ts", "@/lib/db"), "web/lib/db.ts");
  assert.equal(target("ws/app/main.test.ts", "@acme/rules"), undefined);
  // the name with no extension is probed first, so it takes the alias over
  renameSync(join(mixed, "web/lib/db.ts"), join(mixed, "web/lib/kept.ts"));
  put("web/lib/db.tsx", "export function listOrders() { return fetch('/orders'); }\n");
  put("ws/packages/rules/src/index.ts", "export function classify(x: number) { return fetch(`/c/${x}`); }\n");
  const r = build();
  assert.equal(r.cache.parsed, 3, "the three new names, and none of the files that import them");
  equalsFull(r);
  assert.equal(target("web/app/api/orders/route.ts", "@/lib/db"), "web/lib/db.tsx");
  assert.equal(target("ws/app/main.test.ts", "@acme/rules"), "ws/packages/rules/src/index.ts");
  // and back: a target that has gone is not kept
  rmSync(join(mixed, "web/lib/db.tsx"));
  renameSync(join(mixed, "web/lib/kept.ts"), join(mixed, "web/lib/db.ts"));
  rmSync(join(mixed, "ws/packages"), { recursive: true });
  equalsFull(build());
  assert.equal(target("ws/app/main.test.ts", "@acme/rules"), undefined);
});

test("a file renamed, and a folder removed", () => {
  build();
  renameSync(join(mixed, "py/telemetry/alerts.py"), join(mixed, "py/telemetry/warnings_out.py"));
  let r = build();
  assert.equal(r.cache.parsed, 1, r.cache.reason);
  equalsFull(r);
  rmSync(join(mixed, "cpp"), { recursive: true });
  r = build();
  assert.equal(r.cache.parsed, 0, r.cache.reason);
  equalsFull(r);
});

test("an edit in one language links only that language again", () => {
  build();
  for (const [lang, rel, more] of [["python", "py/telemetry/storage.py", "\n\ndef vg_more():\n    return 1\n"], ["bash", "ops/deploy.sh", "\nvg_more() { curl http://y; }\n"]]) {
    appendFileSync(join(mixed, rel), more);
    const r = build();
    assert.deepEqual(r.cache.linked, [lang]);
    assert.equal(r.cache.parsed, 1);
    equalsFull(r);
  }
});

// Found while reading what a parse depends on: shell inside another file is
// parsed, and its bytes were not among those compared, so an edit read as
// "nothing moved" until some other file came or went.
test("an edit to a composite action or a Dockerfile is seen", () => {
  put(".github/actions/setup/action.yml", "name: s\nruns:\n  using: composite\n  steps:\n    - shell: bash\n      run: echo one\n");
  build();
  for (const [rel, text] of [
    [".github/actions/setup/action.yml", "name: s\nruns:\n  using: composite\n  steps:\n    - shell: bash\n      run: curl http://two\n"],
    ["web/Dockerfile", "FROM node:20\nRUN curl http://three\n"],
  ]) {
    put(rel, text);
    const r = build();
    assert.notEqual(r.cache.mode, "hit", rel);
    assert.equal(r.cache.parsed, 1, rel);
    equalsFull(r);
  }
});

test("a SQL function another file defines, and what a function in another file does with a callback", () => {
  put("db/db/uses.sql", "SELECT total_of(1);\n");
  put("ops/run_sql.sh", "#!/bin/bash\npsql -f ../db/db/uses.sql\n");
  put("web/lib/later.ts", "export function onDone(cb: () => void) { cb(); }\n");
  put("web/lib/job.test.ts", 'import { onDone } from "./later";\nimport { test } from "node:test";\nfunction work() { return fetch("/w"); }\nexport function job() { onDone(() => { work(); }); }\ntest("j", () => { job(); });\n');
  equalsFull(build());
  put("db/db/defines.sql", "CREATE FUNCTION total_of(x int) RETURNS int AS $$ SELECT x $$ LANGUAGE sql;\n");
  equalsFull(build());
  put("web/lib/later.ts", "export function onDone(cb: () => void) { setTimeout(cb, 5); }\n");
  equalsFull(build());
  put("db/db/defines.sql", "SELECT 1;\n");
  equalsFull(build());
});

// ── GDScript (2026-12-30) ──
// What a call means in one script can be decided by another file: a script that
// extends its class, a class_name, an autoload, the script a scene attaches. The
// parser reads one file and the linker reads them all, so each case below must
// reach threads whose own files were not edited. `reaches` says it did: a case
// that changed nothing would prove nothing. Most entry points here are tests,
// normally kept as their reach only, which would hide a changed call: these
// builds keep them whole (VG_TEST_THREADS=full). They work in a project of its
// own, the Godot one and its Python tool: the other languages answer nothing
// here, and one more language is enough to see that only GDScript is linked.
const godot = (name, fn) => test(`GDScript: ${name}`, () => {
  const was = [mixed, mixedCache, process.env.VG_TEST_THREADS];
  [mixed, mixedCache] = [join(root, "..", "godot"), join(root, "..", "godot-cache")];
  process.env.VG_TEST_THREADS = "full";
  if (!existsSync(mixed)) copyOf(MIXED.gdscript, mixed);
  try { fn(); } finally {
    [mixed, mixedCache] = was;
    if (was[2] === undefined) delete process.env.VG_TEST_THREADS; else process.env.VG_TEST_THREADS = was[2];
  }
});
const threadOf = (r, id) => r.envelope.threads.find((t) => t.entryPointId === `game/${id}`);
const swap = (rel, find, repl) => {
  const text = readFileSync(join(mixed, rel), "utf-8");
  assert.ok(text.includes(find), `${rel} contains ${find}`);
  writeFileSync(join(mixed, rel), text.replace(find, repl));
};
/** Build, change, build again: equal to a full build, and the named thread moved. Then back. */
function godotCase({ change, reaches, parsed = 1 }) {
  const was = build();
  const kept = join(root, "..", "game-kept");
  cpSync(join(mixed, "game"), kept, { recursive: true });
  let r;
  try {
    change();
    r = build();
    assert.equal(r.cache.parsed, parsed, r.cache.reason);
    assert.deepEqual(r.cache.linked, ["gdscript"]);
    assert.deepEqual([...r.languages].sort(), ["gdscript", "python"], "a language that is not linked again");
    equalsFull(r);
    assert.ok(threadOf(was, reaches), `${reaches} is a thread`);
    assert.ok(JSON.stringify(threadOf(r, reaches)) !== JSON.stringify(threadOf(was, reaches)), `the change reaches ${reaches}`);
    assert.equal(build().cache.mode, "hit");
  } finally {
    rmSync(join(mixed, "game"), { recursive: true });
    renameSync(kept, join(mixed, "game"));
  }
  const back = build();
  equalsFull(back);
  same(back.envelope, was.envelope, "and back to what it was");
  return r;
}
const CHECK = "tests/unit/test_watch.gd:test_check"; // walks watch.gd and lamp.gd
const HARBOUR = "scenes/harbour.tscn:module";

godot("a body edit extracts only the threads that walk the script", () => {
  const r = godotCase({ reaches: CHECK, change: () => swap("game/lamps/lamp.gd", "\tburn()\n\tstate", "\tprint(oil)\n\tburn()\n\tstate") });
  assert.ok(r.cache.extracted > 0 && r.cache.extracted < r.envelope.threads.length, `re-extracted ${r.cache.extracted} of ${r.envelope.threads.length}`);
});

godot("a new script that overrides a function reaches a thread that does not walk it", () => {
  godotCase({ reaches: CHECK, change: () => put("game/lamps/broken_lamp.gd", "extends Lamp\n\n\nfunc light() -> bool:\n\treturn false\n") });
});

godot("a removed script gives a call its one answer back, or takes it away", () => {
  // storm_lamp.gd is the only override of `cost`, which Lamp.burn calls on self
  godotCase({ reaches: CHECK, parsed: 0, change: () => rmSync(join(mixed, "game/lamps/storm_lamp.gd")) });
  godotCase({ reaches: "tests/unit/test_lamp.gd:test_prices", parsed: 0, change: () => rmSync(join(mixed, "game/core/tables.gd")) });
});

godot("a changed type, a changed class_name, and one two scripts share", () => {
  godotCase({ reaches: CHECK, change: () => swap("game/core/watch.gd", "func check(lamp: Lamp)", "func check(lamp: Node)") });
  godotCase({ reaches: CHECK, change: () => swap("game/lamps/lamp.gd", "class_name Lamp", "class_name Lantern") });
  godotCase({ reaches: CHECK, change: () => put("game/lamps/other.gd", "class_name Lamp\nextends RefCounted\n") });
});

godot("a changed scene, and a changed or removed project file", () => {
  godotCase({ reaches: HARBOUR, change: () => swap("game/scenes/harbour.tscn", "res://core/keeper.gd", "res://core/watch.gd") });
  // an autoload pointed at another script, renamed, and the whole project file gone
  godotCase({ reaches: "tests/unit/test_calm.gd:test_calm_is_the_start", change: () => swap("game/project.godot", "Weather=\"*res://core/weather.gd\"", "Weather=\"*res://core/keeper.gd\"") });
  godotCase({ reaches: HARBOUR, change: () => swap("game/project.godot", "Weather=", "Climate=") });
  godotCase({ reaches: "tests/unit/test_calm.gd:test_calm_is_the_start", parsed: 0, change: () => rmSync(join(mixed, "game/project.godot")) });
});

godot("a changed signal connection, and a changed function it names in another script", () => {
  // main's test_check makes a Watch but never runs _ready; a scene with it does
  put("game/scenes/tower.tscn", '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://core/watch.gd" id="1"]\n\n[node name="Tower" type="Node"]\nscript = ExtResource("1")\n');
  put("game/tests/smoke/tower.tscn", readFileSync(join(mixed, "game/scenes/tower.tscn"), "utf-8"));
  const tower = "tests/smoke/tower.tscn:module";
  godotCase({ reaches: tower, change: () => swap("game/core/watch.gd", "bell_rung.connect(on_bell)", "bell_rung.connect(flash_all)") });
  godotCase({ reaches: tower, change: () => swap("game/core/watch.gd", "\tWeather.wind_changed.connect(spare.light)\n", "") });
  // the handler `spare.light` is Lamp's: an override elsewhere takes its answer away
  godotCase({ reaches: tower, change: () => put("game/lamps/broken_lamp.gd", "extends Lamp\n\n\nfunc light() -> bool:\n\treturn false\n") });
});

godot("a resource file (.tres) is not read as source, so it costs no parse, link or thread", () => {
  build();
  put("game/lamps/oil.tres", '[gd_resource type="Resource" format=3]\n\n[ext_resource type="Script" path="res://lamps/lamp.gd" id="1"]\n\n[resource]\nscript = ExtResource("1")\n');
  const r = build();
  assert.deepEqual([r.cache.parsed, r.cache.linked, r.cache.extracted], [0, [], 0], r.cache.reason);
  equalsFull(r);
});
