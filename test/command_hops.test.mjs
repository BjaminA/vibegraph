// Command hops (2026-10-30, src/server/crossings.ts and
// scripts/frontends/script_refs.mjs, a field review's §3.5): a thin script
// lands on the main it runs (`runBy`), only an entry that is the file running
// is a command's target, a module-level literal is a launch only when it names
// a script, and `python -m pkg.mod` runs the module's file.
//
//   npm run test:command-hops
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";

let tmp, hops;
const put = (rel, text) => { mkdirSync(dirname(join(tmp, rel)), { recursive: true }); writeFileSync(join(tmp, rel), text); };
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-hops-"));
  put("pkg/__init__.py", "");
  put("pkg/job.py", "def main():\n    return 1\n\n\nif __name__ == \"__main__\":\n    main()\n");
  put("pkg/cli.py", "def main():\n    return 2\n");
  put("scripts/thin.py", "from pkg.cli import main\n\nif __name__ == \"__main__\":\n    main()\n");
  put("lib/__init__.py", "");
  put("lib/helper.py", "def helper():\n    return 3\n");
  put("app.py", "from lib.helper import helper\n\n\ndef serve():\n    return helper()\n");
  put("tools/run_all.py", [
    "import subprocess",
    "",
    'OWNED = ("data/", "lib/", "log.md")',
    'FORGIVEN = {("c1", "_kept/tools/job-V2.py"), ("c2", "_kept/tools/job-V3.py")}',
    "",
    "",
    "def main():",
    '    subprocess.run(["python", "-m", "pkg.job"])',
    '    subprocess.run(["python", "scripts/thin.py"])',
    '    subprocess.run(["python", "lib/helper.py"])',
    "",
    "",
    'if __name__ == "__main__":',
    "    main()",
    "",
  ].join("\n"));
  const env = buildPolyglotEnvelope(tmp).envelope;
  hops = buildCrossingIndex(env).all.filter((c) => c.kind === "command" && c.file === "tools/run_all.py");
});
after(() => rmSync(tmp, { recursive: true, force: true }));
const hop = (path) => hops.find((h) => h.path === path);

test("python -m pkg.mod runs the module's file", () => {
  assert.deepEqual(hop("-m pkg.job")?.targets.map((t) => t.entryPointId), ["pkg/job.py:main"], JSON.stringify(hops.map((h) => h.path)));
});

test("a thin script lands on the main it runs", () => {
  assert.deepEqual(hop("scripts/thin.py")?.targets.map((t) => t.entryPointId), ["pkg/cli.py:main"]);
});

test("a file whose only entry is a library function is no command target", () => {
  const h = hop("lib/helper.py");
  assert.ok(h, "the hop is still reported");
  assert.deepEqual(h.targets, []);
  assert.match(h.note, /lib\/helper\.py is parsed but has no entry point/);
});

test("a module-level table of folders, or of (commit, path) pairs, is not a launch", () => {
  assert.equal(hops.find((h) => /^(data|lib)\/$|log\.md|_kept\//.test(h.path)), undefined, hops.map((h) => h.path).join(", "));
});
