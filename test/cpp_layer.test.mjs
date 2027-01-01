// A layer rule over C++ (2026-12-21, field report from a native Windows audio
// project keeping an engine free of its plug-in framework):
//   - a quoted include of a header beside the file (`#include "Clock.h"`,
//     no `./`) read as an external package, so the layer rule read it as a
//     forbidden import; it now resolves to the sibling, exactly;
//   - a pass went unverifiable over partly read files OUTSIDE the layer
//     (other plugins); only an unread file IN the layer can hide one of its
//     imports now.
// The cases are the report's table, run through the real `check`.
//
//   npm run test:cpp-layer
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConstraintChecks } from "../scripts/cli/check.mjs";
import { importGraph } from "../src/server/import_graph.ts";
import { coverageGap } from "../src/server/check_coverage.ts";

let base;
before(() => { base = mkdtempSync(join(tmpdir(), "vg-cpplayer-")); process.env.VG_CACHE_DIR = join(base, "cache"); });
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

const ENGINE = { rule: "layer", files: ["engine/"], mayImport: ["engine/", "<array>", "<cmath>"] };
const rule = { id: "c1", kind: "invariant", text: "the engine imports no plug-in framework", scope: { all: true }, source: "human", createdAt: "2026-12-21T00:00:00.000Z", check: ENGINE };
const SYNC = "#include <array>\n#include <cmath>\n\nstruct Clock { std::array<float, 4> taps; };\n";
// the parser reads this only partly (an IR marked `degraded`)
const PARTLY = "#include <array>\nint good() { return 1; }\nint bad( { return @@ 1 }\nstruct S { int x\n";

function check(name, files) {
  const root = join(base, name);
  for (const [rel, text] of Object.entries(files)) { mkdirSync(join(root, rel, ".."), { recursive: true }); writeFileSync(join(root, rel), text); }
  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [rule] }));
  return runConstraintChecks({ root }).results.find((x) => x.id === "c1");
}
const engine = (include) => ({ "engine/Clock.h": SYNC, "engine/Engine.cpp": `${include}\n#include <array>\n\nint run() { return 0; }\n` });

test("the import graph resolves a quoted C++ include beside the file, exactly, and nothing else", () => {
  const imp = (names, line) => ({ type: "import", names, line });
  const edges = importGraph({
    "engine/Engine.cpp": { language: "cpp", nodes: [imp(["Clock.h"], 1), imp(["<array>"], 2), imp(["missing.h"], 3), imp(["dsp/Filter.h"], 4)] },
    "engine/Clock.h": { language: "cpp", nodes: [] },
    "engine/dsp/Filter.h": { language: "cpp", nodes: [] },
    "web/page.ts": { language: "ts", nodes: [{ type: "import_from", module: "helper.ts", line: 1 }] },
    "web/helper.ts": { language: "ts", nodes: [] },
  });
  const to = (from, spec) => edges.find((e) => e.from === from && e.spec === spec)?.to ?? null;
  assert.equal(to("engine/Engine.cpp", "Clock.h"), "engine/Clock.h");
  assert.equal(to("engine/Engine.cpp", "dsp/Filter.h"), "engine/dsp/Filter.h");
  assert.equal(to("engine/Engine.cpp", "<array>"), null);
  assert.equal(to("engine/Engine.cpp", "missing.h"), null, "not beside it: unchanged");
  assert.equal(to("web/page.ts", "helper.ts"), null, "only C++ searches beside the file for a bare name");
});

test("a sibling header passes; through ./ too", () => {
  assert.equal(check("sibling", engine('#include "Clock.h"')).verdict, "pass");
  assert.equal(check("dot", engine('#include "./Clock.h"')).verdict, "pass");
});

test("the framework and a wrapper outside the layer are still violations", () => {
  assert.equal(check("framework", engine("#include <framework/framework_core.h>")).verdict, "violated");
  assert.equal(check("wrapper", { ...engine('#include "../wrapper/Bridge.h"'), "wrapper/Bridge.h": "struct Bridge {};\n" }).verdict, "violated");
  assert.equal(check("vendor", engine("#include <my_nonstandard_header>")).verdict, "violated");
});

test("a partly read file outside the layer leaves the pass standing; inside the layer it does not", () => {
  const outside = check("outside", { ...engine('#include "Clock.h"'), "plugins/Room.cpp": PARTLY });
  assert.equal(outside.verdict, "pass", outside.reason);
  const inside = check("inside", { ...engine('#include "Clock.h"'), "engine/Partial.cpp": PARTLY });
  assert.equal(inside.verdict, "unverifiable", inside.reason);
  assert.match(inside.reason, /engine\/Partial\.cpp/);
});

test("coverageGap for a layer: only the layer's own files, and its tests only when they are checked", () => {
  const unread = [{ file: "plugins/Room.cpp", why: "partly read", language: "cpp" }, { file: "engine/Partial.cpp", why: "partly read", language: "cpp" }, { file: "engine/Partial_test.cpp", why: "partly read", language: "cpp" }];
  assert.deepEqual(coverageGap({}, unread, "layer", ENGINE).map((u) => u.file), ["engine/Partial.cpp", "engine/Partial_test.cpp"]);
  assert.deepEqual(coverageGap({}, unread, "layer", { ...ENGINE, allowTests: true }).map((u) => u.file), ["engine/Partial.cpp"]);
});
