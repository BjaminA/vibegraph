// The ids and commands a hook prints run from the session's shell
// (2026-11-04, a field review: the prompt hook printed a thread id spelled
// from the project, the session's shell sat in the folder above it, and
// `brief` there refused the id; its "Did you mean" listed eight threads that
// shared the function's name and not the one that shared its path).
//
//   npm run test:root-commands
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { lookupEntry } from "../src/shared/entry_lookup.ts";
import { givenRootFlag, rememberRoot, rootArg, rootCommands, takeRootFlag, withRootArg } from "../scripts/cli/root_arg.mjs";
import { runHook } from "../scripts/cli/hooks.mjs";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const REPO = resolve(".");
let base, parent, proj;
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-rootcmd-"));
  process.env.VG_CACHE_DIR = join(base, "cache");
  parent = join(base, "work");
  proj = join(parent, "proj");
  mkdirSync(join(proj, "app"), { recursive: true });
  writeFileSync(join(proj, "app", "main.py"), 'def helper():\n    print("x")\n\n\ndef main():\n    helper()\n\n\nif __name__ == "__main__":\n    main()\n');
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("an id spelled from another folder names its thread when it names one; else the same path is listed first", () => {
  const ids = ["proj/web/app/page.tsx:Page", "proj/web/app/api/route.ts:GET", "proj/admin/app/page.tsx:Page", "proj/web/app/page.tsx:helper", "proj/scripts/page.ts:Page"];
  assert.deepEqual(lookupEntry(ids, "proj/web/app/api/route.ts:GET"), { id: "proj/web/app/api/route.ts:GET", near: [] });
  const up = lookupEntry(ids, "web/app/page.tsx:Page");
  assert.equal(up.id, "proj/web/app/page.tsx:Page");
  assert.match(up.note, /read as proj\/web\/app\/page\.tsx:Page/);
  assert.equal(lookupEntry(["web/app/page.tsx:Page"], "proj/web/app/page.tsx:Page").id, "web/app/page.tsx:Page", "one folder too many, too");
  const two = lookupEntry(ids, "app/page.tsx:Page");
  assert.equal(two.id, null, "two threads end with it: neither is chosen");
  assert.deepEqual(two.near, ["proj/admin/app/page.tsx:Page", "proj/web/app/page.tsx:Page", "proj/web/app/page.tsx:helper", "proj/scripts/page.ts:Page"]);
  assert.ok(!two.near.includes("proj/web/app/api/route.ts:GET"));
});

test("the root as the session's shell spells it", () => {
  assert.equal(rootArg("/a/proj", "/a/proj"), null);
  assert.equal(rootArg("/a/proj", undefined), null);
  assert.equal(rootArg("/a/proj", "/a"), "proj");
  assert.equal(rootArg("/a/proj", "/a/proj/web/app"), "../..");
  assert.equal(rootArg("/a/proj", "/b/c"), "/a/proj");
  assert.equal(rootArg("/a/my proj", "/a"), "'my proj'");
});

test("a command that prints itself again hands back the --root main.mjs took", () => {
  assert.equal(givenRootFlag(), "");
  rememberRoot("/a/my proj");
  assert.equal(givenRootFlag(), "--root '/a/my proj' ");
  rememberRoot(null);
});

test("every printed command gains it, unless it hands arguments on or has one; --root on any command is taken before it parses", () => {
  const text = "Run `vibegraph-knowledge brief app/main.py:main`, `vibegraph check --uncommitted`, `vgk export --root x`, `vibegraph-knowledge trace run -- node a.js`, not `npm test`.";
  assert.equal(withRootArg(text, "proj"), "Run `vibegraph-knowledge brief app/main.py:main --root proj`, `vibegraph check --uncommitted --root proj`, `vgk export --root x`, `vibegraph-knowledge trace run -- node a.js`, not `npm test`.");
  assert.deepEqual(rootCommands({ json: { systemMessage: "`vibegraph-knowledge check`" } }, "/a/proj", "/a"), { json: { systemMessage: "`vibegraph-knowledge check --root proj`" } });
  assert.deepEqual(takeRootFlag(["brief", "x", "--root", base]), { rest: ["brief", "x"], dir: base });
  assert.deepEqual(takeRootFlag([`--root=${base}`, "list"]), { rest: ["list"], dir: base });
  const passed = ["run", "--", "node", "--root", "x"];
  assert.deepEqual(takeRootFlag(passed), { rest: passed, dir: null }, "after -- it is the program's");
  assert.match(takeRootFlag(["--root", join(base, "nowhere")]).error, /is not a directory/);
});

const cli = (args, cwd) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(REPO, "scripts", "cli", "main.mjs"), ...args],
  { cwd, encoding: "utf-8", env: { ...process.env, VIBEGRAPH_PYDEPS: join(REPO, ".pydeps") } });

test("end to end: the hook, fired in the folder above, prints commands that run there; brief reads the hook's id there either way", () => {
  const above = runHook("session-start", { session_id: "rc-1", source: "startup", cwd: parent }, { absRoot: proj, pipeline: {} });
  const said = JSON.stringify(above);
  assert.match(said, /`vibegraph-knowledge constraints add --root proj`/, said.slice(0, 400));
  const here = JSON.stringify(runHook("session-start", { session_id: "rc-2", source: "startup", cwd: proj }, { absRoot: proj, pipeline: {} }));
  assert.ok(!here.includes("--root"), "nothing changes where the shell is at the root");

  const flagged = cli(["brief", "app/main.py:main", "--root", "proj", "--contract"], parent);
  assert.equal(flagged.status, 0, flagged.stderr + flagged.stdout);
  assert.ok(!flagged.stdout.includes("read as"), "the id is the root's own");
  const bare = cli(["brief", "app/main.py:main", "--contract"], parent);
  assert.equal(bare.status, 0, bare.stderr + bare.stdout);
  assert.match(bare.stdout, /^\(app\/main\.py:main read as proj\/app\/main\.py:main: the one thread that id names, spelled from another folder\.\)/);
});
