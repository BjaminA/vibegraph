// Python data I/O (2026-11-03, M-DECLARED.3). A field review on a Python
// research platform: 1,543 calls read or wrote its data store through pandas,
// pyarrow and pathlib on paths built from one imported constant, and
// data-zones found 0 file families: `to_parquet` and `read_parquet` carried no
// effect, and the zones followed only `open(p, "w")` under a root found by
// NAME. Now a shipped catalogue (scripts/io_effects.json) makes them effects
// (so the run floor asks first), the zones read every stamped read and write,
// a path is anchored where it is defined (followed across imports), and a
// project's own writer is proposed as an io-effects entry a person agrees.
// Fixture test/fixtures/declared/io_demo.
//
//   npm run test:py-io
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { dataZonesForProject } from "../src/server/data_zones.ts";
import { ioEffectGaps, proposeIoEffects } from "../src/server/io_effects.ts";
import { loadRegistry, saveRegistry, stateEntry } from "../src/server/stated_registry.ts";
import { personOnlyStep } from "../scripts/cli/actor.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/declared/io_demo");
let env;
before(() => { env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope; });

const zone = (z, key) => z.files.find((f) => f.key === key);
const node = (file, pred) => env.files[file].nodes.find(pred);

test("the catalogue makes a pandas read and write a file effect; a call that returns text is left alone", () => {
  assert.deepEqual(["fs", "read"], ((n) => [n.effectKind, n.effectOp])(node("jobs/report.py", (n) => n.callTarget === "pd.read_parquet")));
  assert.deepEqual(["fs", "write"], ((n) => [n.effectKind, n.effectOp])(node("jobs/pull.py", (n) => n.funcName === "df.to_parquet")));
  assert.equal(node("jobs/misc.py", (n) => (n.callTarget ?? n.funcName) === "df.to_csv")?.effectKind, undefined, "df.to_csv() returns text: no file");
  assert.equal(node("store/paths.py", (n) => n.name === "DATA").pathValue, "<file>/../../.data", "a module-level Path constant says where it points, its dot kept");
});

test("the zones read every stamped read and write, anchored where the path is defined, across imports", () => {
  const z = dataZonesForProject(FIXTURE, env);
  const bars = zone(z, ".data/bars/*.parquet");
  assert.ok(bars, z.files.map((f) => f.key).join(", "));
  assert.deepEqual(bars.writers.map((o) => o.file), ["jobs/pull.py"]);
  assert.deepEqual(bars.readers.map((o) => o.file), ["jobs/report.py"], "the reader goes through `from store import paths as SP`");
  assert.match(bars.readers[0].via, /through SP\.DATA \(store\/paths\.py\)/);
  assert.deepEqual(zone(z, ".data/manifest.json")?.writers.map((o) => o.file), ["jobs/pull.py"], "a Path method on an imported constant writes too");
  assert.equal(zone(z, ".data/exports/daily.json"), undefined, "a project helper's writes wait for an entry");
});

test("the run floor asks before a run that reads through pandas, even with pandas known to stay in process", () => {
  const r = spawnSync("python3", [join(ROOT, "scripts/scan_effects.py"), "--seed-file", "jobs/report.py", "--seed-id", "module/report.fn"],
    { input: JSON.stringify({ files: env.files, pureLibraries: ["pandas", "numpy"] }), encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  const v = JSON.parse(r.stdout);
  assert.equal(v.pure, false);
  assert.match(JSON.stringify(v), /fs/);
});

test("the gap report finds the project's writer and a write no entry covers; agreeing the proposal adds its zones, a model's proposal adds nothing", () => {
  const { gaps, helpers } = ioEffectGaps(env.files);
  assert.deepEqual(helpers.map((h) => [h.call, h.op, h.path, h.uses]), [["jobs.export:write_manifest", "write", 0, 2]], "named by the linker, not by a name another function could share");
  assert.ok(gaps.some((g) => g.call === "*.to_orc"), gaps.map((g) => g.call).join(", "));
  assert.ok(!gaps.some((g) => g.call === "*.to_csv"), "text, not a file");
  const [p] = proposeIoEffects(helpers);
  assert.deepEqual([p.id, p.status, p.by, p.what], ["helper:jobs.export.write_manifest", "proposed", "facts", { call: "jobs.export:write_manifest", op: "write", path: 0 }]);

  const tmp = mkdtempSync(join(tmpdir(), "vg-io-"));
  try {
    cpSync(FIXTURE, tmp, { recursive: true });
    const input = { id: p.id, what: p.what, cite: p.cite };
    saveRegistry(tmp, stateEntry(tmp, loadRegistry(tmp, "io-effects"), input, "agent").table);
    const e = buildPolyglotEnvelope(tmp, { skipSystem: true }).envelope;
    assert.equal(zone(dataZonesForProject(tmp, e), ".data/exports/daily.json"), undefined, "a proposal reaches nothing");
    saveRegistry(tmp, stateEntry(tmp, loadRegistry(tmp, "io-effects"), input, "human").table);
    const z = dataZonesForProject(tmp, e);
    assert.deepEqual(zone(z, ".data/exports/daily.json")?.writers.map((o) => o.fn), ["export_daily"]);
    assert.deepEqual(zone(z, ".data/exports/weekly.json")?.writers.map((o) => o.fn), ["export_weekly"]);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  for (const sub of ["agree", "reject", "remove"]) assert.equal(personOnlyStep("io-effects", [sub]), `io-effects ${sub}`);
});
