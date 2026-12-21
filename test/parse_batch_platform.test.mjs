// A batch parse on a platform with no `fork` (2026-12-21, field report from a
// Windows machine: Python there offers only `spawn`, so `parse_cst.py --batch`
// with two or more files and several workers raised "cannot find context for
// 'fork'" and stopped the whole export, C++ files included). Where there is
// no fork the batch runs serially; its output must equal `--workers 1`.
//
// Windows is simulated on Linux: multiprocessing's start methods are patched
// to ['spawn'] and asking for a fork context raises, as it does there.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PARSE = join(ROOT, "scripts", "parse_cst.py");
const ENV = { ...process.env, PYTHONPATH: join(ROOT, ".pydeps") };
const DEMO = join(ROOT, "test", "fixtures", "deps", "sibling_demo", "tools");
const INPUT = [`${join(DEMO, "harvest.py")}\ttools.harvest`, `${join(DEMO, "archive.py")}\ttools.archive`, join(DEMO, "absent_zz.py")].join("\n") + "\n";

/** Run the batch, optionally on a Python whose multiprocessing has no fork. */
function batch(workers, noFork) {
  const patch = noFork
    ? "import multiprocessing as mp\nmp.get_all_start_methods = lambda: ['spawn']\n_gc = mp.get_context\ndef _no_fork(method=None):\n    if method == 'fork':\n        raise ValueError(\"cannot find context for 'fork'\")\n    return _gc(method)\nmp.get_context = _no_fork\n"
    : "";
  const code = `${patch}import runpy, sys\nsys.argv = [${JSON.stringify(PARSE)}, '--batch', '--workers', '${workers}']\nrunpy.run_path(${JSON.stringify(PARSE)}, run_name='__main__')\n`;
  const r = spawnSync("python3", ["-c", code], { input: INPUT, encoding: "utf-8", env: ENV, cwd: dirname(PARSE) });
  return { status: r.status, stderr: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
}

test("with no fork, a batch of several files and workers parses serially, exactly as --workers 1", () => {
  const serial = batch(1, false);
  assert.equal(serial.status, 0, serial.stderr);
  const noFork = batch(4, true);
  assert.equal(noFork.status, 0, noFork.stderr);
  assert.doesNotMatch(noFork.stderr, /cannot find context/);
  assert.equal(Object.keys(noFork.out.files).length, 2);
  assert.equal(Object.keys(noFork.out.errors).length, 1, "the missing file is still reported, not fatal");
  assert.deepEqual(noFork.out, serial.out);
});

test("where fork exists, several workers still give the serial result", () => {
  assert.deepEqual(batch(4, false).out, batch(1, false).out);
});
