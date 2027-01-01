// What a path holds, asked before a command runs (2026-12-10,
// src/server/store_holds.ts, `stores holds <path…>`): the ratified store that
// covers a file, the stores and stated files under a folder, and a folder that
// is the project or above it. No parse. A throwaway project in a temp folder.
//
//   npm run test:store-holds
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { holdsFor, holdsLine } from "../src/server/store_holds.ts";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let tmp, p;
const put = (rel, text = "x\n") => { mkdirSync(dirname(join(p, rel)), { recursive: true }); writeFileSync(join(p, rel), text); };
const entry = (glob, kind, status = "ratified") => ({ glob, kind, writers: [], readers: [], evidence: [], status });

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-holds-"));
  p = join(tmp, "proj");
  put("data/a.json", "{}\n");
  put("data/2024/b.json", "{}\n");
  put("data-old/c.json", "{}\n");
  put("config/app/.env", "K=1\n");
  put("dist/out.json", "[]\n");
  put("logs/run.log");
  put("src/app.py", "print(1)\n");
  put(".vibegraph/constraints.json", JSON.stringify({ version: "1", constraints: [] }));
  put(".vibegraph/software/tool.json", "{}\n");
  put(".vibegraph/knowledge/README.md", "generated\n");
  put(".vibegraph/stores.json", JSON.stringify({ version: 1, entries: [
    entry("data/**", "records"), entry("**/.env", "secret"), entry("dist/out.json", "generated"), entry("logs/**", "append-only", "proposed"),
  ] }));
  mkdirSync(join(tmp, "elsewhere"));
});
after(() => rmSync(tmp, { recursive: true, force: true }));

const one = (path) => holdsFor(p, [path], p).paths[0];
const globs = (h) => h.contains.map((s) => s.glob).sort();

test("a file: the ratified store that covers it; a proposed store is not counted, and the report says how many were not", () => {
  const r = holdsFor(p, ["data/a.json", "src/app.py", "logs/run.log", "dist/out.json", "config/app/.env"], p);
  const [data, src, log, out, env] = r.paths;
  assert.deepEqual(data.store, { glob: "data/**", kind: "records" });
  assert.equal(data.rel, "data/a.json");
  assert.equal(src.store, null);
  assert.equal(log.store, null, "logs/** is only proposed: nobody agreed it");
  assert.deepEqual(out.store, { glob: "dist/out.json", kind: "generated" });
  assert.deepEqual(env.store, { glob: "**/.env", kind: "secret" });
  assert.equal(r.ratified, 3);
  assert.equal(r.proposedNotCounted, 1);
  assert.match(r.limits, /proposed store is not counted/);
  assert.match(holdsLine(src), /no ratified store and no stated file/);
});

test("a folder: the stores under it, by the folder a glob fixes or by a walk when it fixes none", () => {
  const data = one("data");
  assert.ok(data.store?.glob === "data/**" || globs(data).includes("data/**"), "the store's own folder");
  assert.deepEqual(globs(one("dist")), ["dist/out.json"], "a plain path under the folder");
  assert.deepEqual(globs(one("config")), ["**/.env"], "found on disk: the glob fixes no folder");
  assert.equal(one("config").partly, false);
  assert.deepEqual(one("data/2024").store, { glob: "data/**", kind: "records" }, "inside the store");
  assert.deepEqual(globs(one("data-old")), [], "a folder whose name only starts like the store's");
  assert.equal(one("data-old").store, null);
  assert.deepEqual(globs(one("src")), []);
  const gone = one("nowhere/yet");
  assert.equal(gone.exists, false);
  assert.deepEqual(globs(gone), []);
});

test("stated files: the rules and specs a person stated, and never the generated export", () => {
  assert.equal(one(".vibegraph/constraints.json").stated, ".vibegraph/constraints.json");
  assert.equal(one(".vibegraph/stores.json").stated, ".vibegraph/stores.json");
  assert.equal(one(".vibegraph/software/tool.json").stated, ".vibegraph/software/");
  assert.equal(one(".vibegraph/knowledge/README.md").stated, null);
  assert.deepEqual(one(".vibegraph").containsStated, [".vibegraph/constraints.json", ".vibegraph/software/", ".vibegraph/stores.json"]);
  assert.deepEqual(one(".vibegraph/knowledge").containsStated, []);
});

test("the project root and a folder above it cover everything; a folder beside it is outside", () => {
  for (const path of [".", "..", p, tmp]) {
    const h = one(path);
    assert.equal(h.coversProject, true, path);
    assert.deepEqual(globs(h), ["**/.env", "data/**", "dist/out.json"], path);
    assert.equal(h.containsStated.length, 3, path);
  }
  const beside = one(join(tmp, "elsewhere"));
  assert.equal(beside.outside, true);
  assert.equal(beside.coversProject, false);
  assert.equal(beside.rel, null);
  assert.deepEqual(globs(beside), []);
  assert.match(holdsLine(beside), /outside the project/);
});

test("the command: JSON a guard can read, relative paths from the current folder, exit 0 whatever it finds, 2 with no path", () => {
  const cli = (args, cwd = p) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "scripts/cli/main.mjs"), ...args], { cwd, encoding: "utf-8", env: { ...process.env, VG_CACHE_DIR: join(tmp, "cache") } });
  const r = cli(["stores", "holds", "data/a.json", "src/app.py", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(report.paths.map((h) => h.store?.kind ?? null), ["records", null]);
  const text = cli(["stores", "holds", "config"]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /config: holds \*\*\/\.env \(secret\)/);
  const from = cli(["stores", "holds", "data/a.json", "--json", "--root", p], tmp);
  assert.equal(from.status, 0, from.stderr);
  assert.equal(JSON.parse(from.stdout).paths[0].store?.glob, "data/**", "with --root, from another folder");
  assert.equal(cli(["stores", "holds"]).status, 2);
});
