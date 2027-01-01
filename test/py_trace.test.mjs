// The Python run recorder (2026-11-03, M-DECLARED.7; scripts/py_tracer/
// sitecustomize.py, loaded by `trace run`). A field review on a research
// platform: its data store is millions of files whose paths the code builds at
// run time, and the static reading placed some of them. A recorded run says
// which file family each open, remove or rename reached, and the project line
// that made it, never a file name or a value. Built on a small project made
// here; tracing is switched on by seeding .vibegraph/trace.json as a person's
// `trace enable` writes it, the way other suites seed an agreed state.
//
//   npm run test:py-trace
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const tmp = mkdtempSync(join(tmpdir(), "vg-pytrace-"));
const proj = join(tmp, "p");
process.env.VG_CACHE_DIR = join(tmp, "cache");
const PY = process.env.VG_PYTHON || "python3";
const put = (rel, lines) => { mkdirSync(join(proj, rel, ".."), { recursive: true }); writeFileSync(join(proj, rel), lines.join("\n") + "\n"); };
put("jobs/build.py", [
  "import json",
  "import sys",
  "from pathlib import Path",
  "",
  "ROOT = Path(__file__).resolve().parents[1]",
  "OUT = ROOT / \"data\" / \"out\"",
  "",
  "",
  "def main():",
  "    raw = json.loads((ROOT / \"data\" / \"raw\" / \"in.json\").read_text())",
  "    for day in raw[\"days\"]:",
  "        (OUT / f\"{day}.json\").write_text(json.dumps({\"day\": day}))",
  "    with open(sys.argv[1], \"w\") as f:",
  "        f.write(\"x\\n\")",
  "",
  "",
  "if __name__ == \"__main__\":",
  "    main()",
]);
put("data/raw/in.json", [JSON.stringify({ days: ["2031-01-01", "2031-01-02"] })]);
mkdirSync(join(proj, "data/out"), { recursive: true });
mkdirSync(join(proj, "data/side"), { recursive: true });
// a project's own sitecustomize, which must still run
const marker = join(tmp, "own-sitecustomize-ran");
put("hooks/sitecustomize.py", ["import os", `open(${JSON.stringify(marker)}, "w").close()`]);
const ARGS = ["jobs/build.py", "data/side/ledger-of-ann.csv"];
const traceFiles = () => { try { return readdirSync(join(proj, ".vibegraph/traces")).filter((f) => f.endsWith(".jsonl")); } catch { return []; } };
const traceText = () => traceFiles().map((f) => readFileSync(join(proj, ".vibegraph/traces", f), "utf-8")).join("");
let runTrace, pyTracerDir;

before(async () => ({ runTrace, pyTracerDir } = await import("../scripts/cli/trace.mjs")));
after(() => rmSync(tmp, { recursive: true, force: true }));

test("off, nothing is recorded: not by trace run, not by the recorder loaded by hand", () => {
  assert.equal(runTrace(["run", proj, "--", PY, ...ARGS]).exitCode, 1);
  const env = { ...process.env, PYTHONPATH: pyTracerDir(), VG_TRACE_ROOT: proj };
  const r = spawnSync(PY, ARGS, { cwd: proj, env, encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(traceFiles(), [], "the recorder reads trace.json first and does nothing while it says off");
});

test("on, a run records the family each file operation reaches and the line that made it, never a name", () => {
  mkdirSync(join(proj, ".vibegraph"), { recursive: true });
  writeFileSync(join(proj, ".vibegraph/trace.json"), JSON.stringify({ enabled: true, at: "2031-01-01T00:00:00.000Z", by: "a person" }, null, 2) + "\n");
  const saved = process.env.PYTHONPATH;
  process.env.PYTHONPATH = join(proj, "hooks");
  let r;
  try { r = runTrace(["run", proj, "--", PY, ...ARGS]); } finally { if (saved === undefined) delete process.env.PYTHONPATH; else process.env.PYTHONPATH = saved; }
  assert.equal(r.exitCode, 0, r.text);
  assert.ok(existsSync(join(proj, "data/out/2031-01-02.json")), "the program ran as it would without the recorder");
  assert.ok(existsSync(marker), "the project's own sitecustomize still ran");
  const cfg = JSON.parse(readFileSync(join(proj, ".vibegraph/trace/config.json"), "utf-8"));
  assert.ok(cfg.paths?.some((p) => p.zone === "zone:files:data/out"), "the config carries the static families, with their zone boxes");
  assert.ok(traceFiles().some((f) => /^run-.*-py\d+\.jsonl$/.test(f)));
  const lines = traceText().trim().split("\n").map((l) => JSON.parse(l));
  const at = (action, zone) => lines.find((l) => l.action === action && l.zone === zone);
  assert.deepEqual(at("read", "zone:files:data/raw")?.caller, "jobs/build.py:10");
  assert.equal(at("write", "zone:files:data/out")?.caller, "jobs/build.py:12");
  assert.equal(lines.filter((l) => l.action === "write" && l.zone === "zone:files:data/out").length, 1, "one line per distinct operation, not per file");
  assert.ok(lines.every((l) => l.actor === "jobs/build.py" && l.source === "vibegraph-tracer"));
  const side = lines.find((l) => l.zone === "unmatched");
  assert.deepEqual([side?.action, side?.family, side?.caller], ["write", "data/side/*.csv", "jobs/build.py:13"], "a path the code builds at run time: its folder and extension");
  const text = traceText();
  for (const v of ["2031-01-0", "ledger-of-ann", "in.json", "config.json"]) assert.ok(!text.includes(v), `the trace never holds ${v}`);
  assert.ok(lines.every((l) => !/\.pyc?$/.test(l.family ?? "")), "the modules Python imports are not file operations of the program");
  assert.match(r.text, /write files:data\/out/, "status folds the run onto the map's zone box");
  assert.match(r.text, /no zone the code shows holds[\s\S]*jobs\/build\.py write data\/side\/\*\.csv \(jobs\/build\.py:13\)/);
});
