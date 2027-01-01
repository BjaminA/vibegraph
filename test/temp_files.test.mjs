// Scratch files and the sweep of abandoned ones: a file
// has no name while it is in use, so a killed run leaves none; the sweep
// removes what an owner that is gone left, and nothing else; a copy that holds
// a person's own words is removed only once they are saved.
//
//   npm run test:temp-files
import { actAsPerson } from "./helpers/person.mjs";
import { unguardedTests } from "./helpers/sweep_guard.mjs";
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hostHash, openScratch, ownedFolder, sweepAbandoned } from "../scripts/temp_files.mjs";
import { runSoftware } from "../scripts/cli/software.mjs";
import { loadSpec } from "../src/server/software_store.ts";
import { makeRunSandbox } from "../src/server/run/sandbox.ts";
// The software_edit cases act as a PERSON.
actAsPerson();

const posix = process.platform !== "win32";
const REGEN = pathToFileURL(resolve("scripts/regen_polyglot.mjs")).href;
const saved = Object.fromEntries(["TMPDIR", "TMP", "TEMP", "VG_CACHE_DIR", "EDITOR", "VISUAL"].map((k) => [k, process.env[k]]));
let base, tmp;
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-tf-"));
  process.env.VG_CACHE_DIR = join(base, "cache");
  delete process.env.VISUAL;
});
beforeEach(() => {
  tmp = mkdtempSync(join(base, "tmp-"));
  for (const k of ["TMPDIR", "TMP", "TEMP"]) process.env[k] = tmp;
});
after(() => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(base, { recursive: true, force: true });
});

/** A pid nothing runs under: that of a process that has ended. */
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;
const newName = (pid, host = hostHash()) => `vg-lines-${host}-${pid}-0123456789ab`;
const HOUR = 60 * 60 * 1000;
/** Set an entry's last write `ms` ago. */
const age = (path, ms) => { const t = new Date(Date.now() - ms); utimesSync(path, t, t); };
/** A folder as older versions made it, last written `ms` ago. */
function oldFolder(name, ms, files = { "out.ndjson": "{}\n" }) {
  const d = join(tmp, name);
  mkdirSync(d);
  for (const [f, text] of Object.entries(files)) { writeFileSync(join(d, f), text); age(join(d, f), ms); }
  age(d, ms);
  return d;
}

test("a scratch file has no name while it is open, is private, and reads back what was written", { skip: !posix }, () => {
  const s = openScratch("lines");
  assert.equal(s.path, null);
  assert.deepEqual(readdirSync(tmp), []);
  assert.equal(fstatSync(s.fd).mode & 0o777, 0o600);
  writeSync(s.fd, "kept");
  const buf = Buffer.alloc(8);
  assert.equal(readSync(s.fd, buf, 0, 8, 0), 4);
  assert.equal(buf.toString("utf-8", 0, 4), "kept");
  const { fd } = s;
  s.release();
  assert.throws(() => fstatSync(fd), /EBADF/);
  s.release(); // again: nothing to do, and no other file's descriptor is closed
});

test("where the name has to stay (Windows), it says who owns it, and release or an exit removes it", () => {
  const s = openScratch("lines", { keepName: true });
  assert.match(readdirSync(tmp).join(), new RegExp(`^vg-lines-${hostHash()}-${process.pid}-[0-9a-f]{12}$`));
  s.release();
  assert.deepEqual(readdirSync(tmp), []);
  const url = pathToFileURL(resolve("scripts/temp_files.mjs")).href;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { openScratch } from ${JSON.stringify(url)}; openScratch("lines", { keepName: true }); process.exit(4);`], { encoding: "utf-8" });
  assert.equal(r.status, 4, r.stderr);
  assert.deepEqual(readdirSync(tmp), []);
});

test("the sweep removes a dead owner's entry and keeps a live owner's and another machine's", () => {
  const dead = newName(deadPid());
  const live = newName(process.pid);
  const elsewhere = newName(deadPid(), "00000000");
  for (const n of [dead, live, elsewhere]) writeFileSync(join(tmp, n), "x");
  assert.deepEqual(sweepAbandoned(), [dead]);
  assert.deepEqual(readdirSync(tmp).sort(), [live, elsewhere].sort());
});

test("an old version's folder goes once it has been idle for an hour, and a younger one stays", () => {
  oldFolder("vg-lines-AAAAAA", 2 * HOUR);
  oldFolder("vg-lines-BBBBBB", 2 * HOUR, {});
  oldFolder("vg-lines-CCCCCC", HOUR / 2);
  // the folder is old, but its file is still being written
  const busy = oldFolder("vg-lines-DDDDDD", 2 * HOUR);
  age(join(busy, "out.ndjson"), 1000);
  assert.deepEqual(sweepAbandoned().sort(), ["vg-lines-AAAAAA", "vg-lines-BBBBBB"]);
  assert.deepEqual(readdirSync(tmp).sort(), ["vg-lines-CCCCCC", "vg-lines-DDDDDD"]);
});

test("a link, an unexpected shape and a person's copy all stay", { skip: !posix && "needs links" }, () => {
  const target = join(base, "target");
  mkdirSync(target);
  writeFileSync(join(target, "out.ndjson"), "a file that is not ours to remove");
  age(join(target, "out.ndjson"), 2 * HOUR);
  age(target, 2 * HOUR);
  symlinkSync(target, join(tmp, "vg-lines-LINKED"));
  symlinkSync(join(target, "out.ndjson"), join(tmp, newName(deadPid())));
  const linkInside = oldFolder("vg-lines-INLINK", 2 * HOUR, {});
  symlinkSync(join(target, "out.ndjson"), join(linkInside, "out.ndjson"));
  age(linkInside, 2 * HOUR);
  oldFolder("vg-lines-EXTRAS", 2 * HOUR, { "out.ndjson": "", "notes.txt": "mine" });
  oldFolder("vg-lines-OTHERF", 2 * HOUR, { "notes.txt": "mine" });
  oldFolder("vg-lines-a-longer-name", 2 * HOUR);
  oldFolder("vg-spec-AAAAAA", 2 * HOUR, { "tool.json": "a person's words" });
  oldFolder("vg-run-sandbox-AAAAAA", 2 * HOUR); // no owner in the name: nobody can say it is abandoned
  oldFolder("vg-changeset-AAAAAA", 2 * HOUR);
  mkdirSync(join(tmp, `${newName(deadPid())}`)); // the new name, but a folder
  writeFileSync(join(tmp, "vg-lines-FILE00"), "the old name, but a file");
  age(join(tmp, "vg-lines-FILE00"), 2 * HOUR);
  const all = readdirSync(tmp).sort();
  assert.deepEqual(sweepAbandoned(), []);
  assert.deepEqual(readdirSync(tmp).sort(), all);
  assert.equal(readFileSync(join(target, "out.ndjson"), "utf-8"), "a file that is not ours to remove");
});

/** runLines in its own process (the sweep is once per process) on a one-line child. */
function runLines(script) {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
    import { runLines } from ${JSON.stringify(REGEN)};
    const items = runLines({ bin: process.execPath, argv: ["-e", ${JSON.stringify(script)}] }, { input: "", cwd: process.cwd(), pipeline: {} });
    console.log(JSON.stringify({ n: items.length, last: items.at(-1)?.i, sizes: [...new Set(items.map((x) => x.s?.length))] }));`], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test("a run sweeps first, and a sweep that cannot remove something does not fail the run", { skip: (!posix || process.getuid() === 0) && "needs a folder this user cannot write to" }, () => {
  assert.deepEqual(sweepAbandoned({ dir: join(tmp, "no-such-folder") }), []);
  oldFolder("vg-lines-AAAAAA", 2 * HOUR);
  const stuck = oldFolder("vg-lines-STUCK0", 2 * HOUR);
  chmodSync(stuck, 0o500); // its file cannot be removed
  try {
    assert.equal(runLines("console.log('{\"i\":7}')").last, 7);
    assert.deepEqual(readdirSync(tmp), ["vg-lines-STUCK0"]);
  } finally { chmodSync(stuck, 0o700); }
});

test("an output of several chunks reads back whole, a line across a chunk's edge included", () => {
  const got = runLines("const s = 'x'.repeat(1000003); for (let i = 0; i < 40; i++) require('fs').writeSync(1, JSON.stringify({ i, s }) + '\\n')");
  assert.deepEqual(got, { n: 40, last: 39, sizes: [1000003] });
  assert.deepEqual(readdirSync(tmp), []);
});

test("a throwaway project copy that fails half way is removed, and so is one whose example file cannot be written", { skip: (!posix || process.getuid() === 0) && "needs a file this user cannot read" }, () => {
  const project = join(base, "project");
  mkdirSync(join(project, "data"), { recursive: true });
  writeFileSync(join(project, "a.py"), "x = 1\n");
  const ok = makeRunSandbox(project, { rel: "data/new/example.csv", content: "a,b\n" });
  assert.equal(readFileSync(join(ok.root, "data/new/example.csv"), "utf-8"), "a,b\n");
  assert.ok(existsSync(join(ok.root, "a.py")));
  ok.dispose();
  assert.deepEqual(readdirSync(tmp), []);
  assert.throws(() => makeRunSandbox(project, { rel: "a.py/example.csv", content: "" }));
  assert.deepEqual(readdirSync(tmp), [], "the example's folder is a file");
  writeFileSync(join(project, "secret.txt"), "x");
  chmodSync(join(project, "secret.txt"), 0);
  assert.throws(() => makeRunSandbox(project), /EACCES/);
  assert.deepEqual(readdirSync(tmp), [], "a file that cannot be copied");
});

test("a project copy says who owns it, and the sweep removes it only once that owner has gone", { skip: !posix && "needs links" }, () => {
  const mine = [ownedFolder("run-sandbox"), ownedFolder("changeset")].map((p) => basename(p));
  for (const [i, kind] of ["run-sandbox", "changeset"].entries()) {
    assert.match(mine[i], new RegExp(`^vg-${kind}-${hostHash()}-${process.pid}-[0-9a-f]{12}$`));
    assert.equal(lstatSync(join(tmp, mine[i])).mode & 0o777, 0o700);
  }
  const outside = join(base, "outside");
  mkdirSync(outside);
  writeFileSync(join(outside, "keep.txt"), "not ours");
  const dead = ["run-sandbox", "changeset"].map((k) => `vg-${k}-${hostHash()}-${deadPid()}-0123456789ab`);
  for (const n of dead) {
    mkdirSync(join(tmp, n, "src"), { recursive: true });
    writeFileSync(join(tmp, n, "src/a.py"), "x = 1\n");
    symlinkSync(outside, join(tmp, n, "linked"));
  }
  const elsewhere = `vg-changeset-00000000-${deadPid()}-0123456789ab`;
  const spec = `vg-spec-${hostHash()}-${deadPid()}-0123456789ab`;
  for (const n of [elsewhere, spec]) mkdirSync(join(tmp, n));
  const link = `vg-run-sandbox-${hostHash()}-${deadPid()}-ba9876543210`;
  symlinkSync(outside, join(tmp, link));
  assert.deepEqual(sweepAbandoned().sort(), [...dead].sort());
  assert.deepEqual(readdirSync(tmp).sort(), [...mine, elsewhere, spec, link].sort());
  assert.equal(readFileSync(join(outside, "keep.txt"), "utf-8"), "not ours");
});

test("a killed server's project copy goes when the next one makes its first", { skip: !posix }, () => {
  const project = join(base, "small");
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, "a.py"), "x = 1\n");
  const sandbox = pathToFileURL(resolve("src/server/run/sandbox.ts")).href;
  const run = (then) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e",
    `import { makeRunSandbox, ownedFolder } from ${JSON.stringify(sandbox)}; const s = makeRunSandbox(${JSON.stringify(project)}); ownedFolder("changeset"); ${then}`], { encoding: "utf-8" });
  assert.equal(run("process.kill(process.pid, 'SIGKILL');").signal, "SIGKILL");
  assert.equal(readdirSync(tmp).length, 2, "both copies were left");
  const r = run("s.dispose();");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readdirSync(tmp).length, 1, "the killed server's two are gone; this one's changeset folder is its own");
  assert.match(readdirSync(tmp)[0], new RegExp(`-${r.pid}-`));
});

test("software edit: the working copy goes once the edit is saved, and stays, named, when it is not", async () => {
  const root = join(base, "sw");
  cpSync("test/fixtures/software/sw_demo", root, { recursive: true });
  const sw = (...args) => runSoftware([...args, "--root", root]);
  const drafted = await sw("add", "ledgerbox", "--from", join(root, "docs/ledgerbox.md"), "--reply", join(root, "docs/reply.json"));
  assert.equal(drafted.exitCode, 0, drafted.text);
  const copies = () => readdirSync(tmp).filter((n) => n.startsWith("vg-spec-"));
  /** An editor that runs `code` on the file it is given as `f`. */
  const editor = (code) => {
    const p = join(base, "editor.mjs");
    writeFileSync(p, `import { readFileSync, writeFileSync } from "node:fs"; const f = process.argv[2]; ${code}`);
    process.env.EDITOR = `${process.execPath} ${p}`;
  };
  const edit = "const s = JSON.parse(readFileSync(f, 'utf-8'));";

  editor(`${edit} s.definition = "A store a person described"; writeFileSync(f, JSON.stringify(s));`);
  const good = await sw("edit", "ledgerbox");
  assert.equal(good.exitCode, 0, good.text);
  assert.equal(loadSpec(root, "ledgerbox").definition, "A store a person described");
  assert.deepEqual(copies(), [], "saved, so the copy is not needed");

  editor("");
  assert.match((await sw("edit", "ledgerbox")).text, /no change/);
  assert.deepEqual(copies(), [], "nothing was written in it");

  // words where a spec keeps none: nothing is saved, so the copy is not thrown away
  editor(`${edit} s.myNotes = "a thought"; writeFileSync(f, JSON.stringify(s));`);
  const unsaved = await sw("edit", "ledgerbox");
  assert.equal(copies().length, 1);
  assert.ok(unsaved.text.includes(join(tmp, copies()[0])), unsaved.text);

  for (const [why, code, says] of [
    ["the editor fails", "writeFileSync(f, 'half a thought'); process.exit(1);", /did not finish cleanly/],
    ["not JSON", "writeFileSync(f, 'half a thought');", /not valid JSON/],
    ["a quote that is in no document", `${edit} s.rules[0].cite = "words no document has"; writeFileSync(f, JSON.stringify(s));`, /refused, nothing written/],
  ]) {
    editor(code);
    const before = new Set(copies());
    const r = await sw("edit", "ledgerbox");
    assert.equal(r.exitCode, 1, why);
    assert.match(r.text, says, why);
    const kept = copies().filter((n) => !before.has(n));
    assert.equal(kept.length, 1, `${why}: the person's copy is kept`);
    assert.ok(r.text.includes(join(tmp, kept[0])), `${why}: and they are told where it is`);
  }
  assert.deepEqual(sweepAbandoned({ now: Date.now() + 100 * HOUR }), []);
  assert.equal(copies().length, 4,"no sweep ever takes one");
});

// A suite that came in with a merge built envelopes in the real temporary
// folder, and nothing said so. What this rule cannot see: helpers/sweep_guard.mjs.
test("every test file that can reach the sweep has a temporary folder of its own", async () => {
  const tests = readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => `test/${f}`);
  const found = await unguardedTests(process.cwd(), tests);
  assert.deepEqual(found.map((x) => x.file), [], `add import "./helpers/private_tmp.mjs"; as the first import of:\n${found.map((x) => `  ${x.file}   (${x.how})`).join("\n")}\n`);
});

test("that rule reads imports, literal import() and programs named in quotes, and nothing in a comment", async () => {
  const root = join(tmp, "repo");
  const put = (f, text) => { mkdirSync(join(root, f, ".."), { recursive: true }); writeFileSync(join(root, f), text); };
  put("scripts/temp_files.mjs", "export const sweep = 1;\n");
  put("scripts/cli/main.mjs", 'import "../temp_files.mjs";\n');
  put("scripts/other.mjs", "export const a = 1;\n");
  put("server.ts", 'import "./scripts/temp_files.mjs";\n');
  put("test/helpers/private_tmp.mjs", "export {};\n");
  put("test/helpers/person.mjs", 'import "./private_tmp.mjs";\n');
  put("test/helpers/start.mjs", 'import { spawn } from "node:child_process"; export const go = () => spawn("node", ["dist/server.js"]);\n');
  const spawns = 'import { spawnSync } from "node:child_process"; import { join } from "node:path";\n';
  const bad = {
    "import.test.mjs": 'import "../scripts/cli/main.mjs";\n',
    "dynamic.test.mjs": 'const m = await import("../scripts/temp_files.mjs");\n',
    "whole.test.mjs": `${spawns}spawnSync("node", ["scripts/cli/main.mjs"]);\n`,
    "arguments.test.mjs": `${spawns}spawnSync("node", ["--no-warnings", "scripts/cli/main.mjs", "export", "."]);\n`,
    "parts.test.mjs": `${spawns}const CLI = join(import.meta.dirname, "..", "scripts", "cli", "main.mjs"); spawnSync("node", [CLI]);\n`,
    "computed.test.mjs": 'const path = "scripts/temp_files.mjs"; await import(path);\n',
    "helper.test.mjs": 'import { go } from "./helpers/start.mjs"; go();\n',
    // the private folder comes too late when it is only imported on the way
    "late.test.mjs": 'import "../scripts/temp_files.mjs"; await import("./helpers/private_tmp.mjs");\n',
    "reads.test.mjs": 'import "../scripts/temp_files.mjs"; console.log(process.env.TMPDIR ?? "/tmp"); // TMPDIR = mine\n',
  };
  const good = {
    "private.test.mjs": 'import "./helpers/private_tmp.mjs"; import "../scripts/temp_files.mjs";\n',
    "person.test.mjs": `import "./helpers/person.mjs"; ${spawns}spawnSync("node", ["scripts/cli/main.mjs"]);\n`,
    "inline.test.mjs": 'import "../scripts/temp_files.mjs"; for (const k of ["TMPDIR", "TMP"]) process.env[k] = "mine";\n',
    "comment.test.mjs": `// await import("../scripts/temp_files.mjs") and "scripts/cli/main.mjs"\n${spawns}spawnSync("git", ["status"]);\n`,
    "data.test.mjs": 'console.log("scripts/cli/main.mjs"); import "../scripts/other.mjs";\n',
  };
  for (const [f, text] of Object.entries({ ...bad, ...good })) put(`test/${f}`, text);
  const found = await unguardedTests(root, Object.keys({ ...good, ...bad }).map((f) => `test/${f}`));
  assert.deepEqual(found.map((x) => x.file).sort(), Object.keys(bad).map((f) => `test/${f}`).sort());
  assert.match(found.find((x) => x.file === "test/whole.test.mjs").how, /names scripts\/cli\/main\.mjs -> scripts\/temp_files\.mjs$/);
});
