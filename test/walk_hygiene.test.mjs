// Walk hygiene (2026-10-28, from a field review: the walk read copies a mobile
// build generates, which nested .gitignore files leave out; a server whose route
// modules are not in the tree was drawn as live; every Brief line read STALE on a
// note). Fixture test/fixtures/trust/unstartable_demo; the git case builds a
// throwaway repository.
//
//   npm run test:walk-hygiene
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { walkSources } from "../src/server/source_walk.ts";
import { projectIgnore } from "../src/server/project_ignore.ts";
import { skippedCount } from "../src/shared/coverage_ledger.ts";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { importGraph } from "../src/server/import_graph.ts";
import { missingImports } from "../src/server/missing_imports.ts";
import { exposureReport } from "../src/server/exposure.ts";
import { fromMissingImports } from "../src/shared/findings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { citationChange } from "../src/server/brief_store.ts";

const ROOT = "test/fixtures/trust/unstartable_demo";
let cache;
before(() => { cache = mkdtempSync(join(tmpdir(), "vg-walk-cache-")); process.env.VG_CACHE_DIR = cache; });
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("the walk leaves out what git ignores, nested .gitignore files too, and says so", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-walk-git-"));
  try {
    for (const d of ["app/src", "app/public/assets"]) mkdirSync(join(tmp, d), { recursive: true });
    writeFileSync(join(tmp, "app/src/main.ts"), "export const a = 1;\n");
    writeFileSync(join(tmp, "app/public/assets/main.ts"), "export const a = 1;\n");
    writeFileSync(join(tmp, "app/.gitignore"), "public/\n");
    execFileSync("git", ["init", "-q"], { cwd: tmp });
    const walked = walkSources(tmp);
    assert.deepEqual(walked.sources.map((s) => s.rel), ["app/src/main.ts"]);
    assert.equal(walked.skippedDirs["app/public"], 1, "reported with its file count");
    assert.deepEqual(projectIgnore(tmp).gitIgnored, ["app/public/"]);
    const all = walkSources(tmp, { ig: projectIgnore(tmp, { VG_NO_GITIGNORE: "1" }) });
    assert.deepEqual(all.sources.map((s) => s.rel).sort(), ["app/public/assets/main.ts", "app/src/main.ts"], "VG_NO_GITIGNORE reads it again");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

// 2026-11-03 (a field review on a Python research platform: `setup` never
// finished, because a `.gitignore`d `.data/` of millions of partition files was
// walked to the end to print how many it held). A skipped tree is worth a
// number, never a wait.
test("a folder the walk skips is counted within a budget, and a count that ran out says so", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-walk-budget-"));
  try {
    mkdirSync(join(tmp, "src"), { recursive: true });
    writeFileSync(join(tmp, "src/main.ts"), "export const a = 1;\n");
    // a skipped tree, deep and wide enough that counting it to the end is a choice
    for (let d = 0; d < 6; d++) {
      mkdirSync(join(tmp, `lake/part=${d}`), { recursive: true });
      for (let f = 0; f < 5; f++) writeFileSync(join(tmp, `lake/part=${d}/rows-${f}.parquet`), "x");
    }
    writeFileSync(join(tmp, ".vibegraphignore"), "lake/\n");

    const whole = walkSources(tmp);
    assert.deepEqual(whole.sources.map((s) => s.rel), ["src/main.ts"], "the tree is not parsed either way");
    assert.equal(whole.skippedDirs.lake, 30, "within budget, the count is exact");
    assert.equal(whole.ledger.skippedDirsCapped, undefined, "nothing to qualify");

    const tight = walkSources(tmp, { count: { perDir: 7 } });
    assert.equal(tight.skippedDirs.lake, 7, "counting stopped at the budget");
    assert.deepEqual(tight.ledger.skippedDirsCapped, ["lake"], "the number is marked a floor");
    assert.equal(skippedCount(7, true), "at least 7 files, counting stopped");

    const none = walkSources(tmp, { count: { deadlineMs: -1 } });
    assert.equal(none.skippedDirs.lake, 0, "out of time, nothing is counted");
    assert.deepEqual(none.ledger.skippedDirsCapped, ["lake"]);
    assert.equal(skippedCount(0, true), "not counted", "and 0 never reads as empty");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("a relative import that names nothing in the tree is missing; a file the parser does not read is not", () => {
  const env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  const m = missingImports(importGraph(env.files), ROOT);
  assert.deepEqual(m.map((x) => `${x.file} ${x.spec}`), ["legacy/src/index.ts ./routes/orders"]);
  const f = fromMissingImports(m, env.threads, new Set(env.entryPoints.map((e) => e.file)));
  assert.equal(f[0].title, "legacy/src/index.ts imports `./routes/orders`, which is not in the tree: it cannot start");
});

test("a server whose file imports what is missing cannot start: on its listener and its box", () => {
  const env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  const l = exposureReport(env, { root: ROOT }).listeners.find((x) => x.file === "legacy/src/index.ts");
  assert.equal(l.cannotStart, "cannot start: it imports `./routes/orders` (line 4), which is not in the tree");
  const m = archModelForEnvelope(env, buildStackIndex(env, resolve(ROOT)), buildCrossingIndex(env), resolve(ROOT), undefined, { applyStore: false });
  const box = m.nodes.find((n) => n.kind === "cluster" && (n.entryPoints ?? []).some((e) => e.startsWith("legacy/src/index.ts")));
  assert.match(box.sublabel, / · cannot start$/);
  assert.ok(box.notes.some((n) => /^It cannot start: it imports `\.\/routes\/orders`/.test(n)));
});

test("a Brief line citing a note is not stale for it: the note is the person's input to one run", () => {
  const facts = { cites: new Map(), code: new Map(), legacy: new Map(), reread: () => null };
  assert.equal(citationChange("note:1", { hashes: { "note:1": "x" }, basis: { "note:1": "keep the names" } }, facts), null);
  assert.match(citationChange("box:api", { hashes: { "box:api": "x" } }, facts), /no longer among the facts/, "every other citation is still checked");
});
