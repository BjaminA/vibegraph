#!/usr/bin/env python3
"""h019 step 1: can a rule's index (the code it governs) find the test that
guards it? Zero tokens. Scored against h018's labels (the test file each
bindable rule's Enforced-by names).

  python3 bench/glossary_tests.py --vg <VibeGraph checkout exporting knownOf> [--repo NAME ...]

Per rule: index = anchorsIn(Rule + Governs) as files; candidates by two finders:
graph (seed files of test entry points whose thread reaches an indexed file)
and beside (test files named after an indexed file). Fixed in
bench/hypotheses/h019-rule-glossary.md.
"""

import argparse
import json
import re
import statistics
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import home  # noqa: E402

BENCH = Path(__file__).resolve().parent
REPOS = ["honojs__hono", "openai__openai-agents-python", "PrefectHQ__fastmcp"]
TEST_PATH = re.compile(r"`([\w./-]+?(?:\.test\.[jt]sx?|_test\.py|/test_\w+\.py))(?::[\d,\-]+)?`")

DUMP = r"""
import fs from "node:fs";
const [vg, tree] = process.argv.slice(1);
const rules = JSON.parse(fs.readFileSync(0, "utf8"));
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { buildStackIndex } = await import(vg + "/src/server/stack.ts");
const { knownOf, anchorsIn } = await import(vg + "/src/server/rule_harvest.ts");
const { envelope: env } = loadEnvelope(tree, null, pipelineHere(tree), { cache: true });
const stack = buildStackIndex(env, tree);
const k = knownOf(env.files, stack, env.entryPoints ?? []);
const all = Object.keys(env.files);
const isTest = (f) => /(^|\/)(tests?|__tests__)\/|\.test\.[jt]sx?$|\.spec\.[jt]sx?$|(^|\/)test_[^/]*\.py$|_test\.py$/.test(f);
const tests = new Set((env.entryPoints ?? []).filter((e) => e.kind === "test").map((e) => e.id));
// test seed file -> files its thread reaches
const reach = new Map();
for (const t of env.threads ?? []) {
  if (!tests.has(t.entryPointId)) continue;
  const seed = t.seed?.file; if (!seed) continue;
  const set = reach.get(seed) ?? new Set();
  for (const f of t.filesReached ?? []) set.add(f);
  reach.set(seed, set);
}
const stem = (f) => f.split("/").pop().replace(/\.(test|spec)\.[jt]sx?$/, "").replace(/\.[jt]sx?$|\.py$/, "").replace(/^test_|_test$/, "");
const rows = rules.map((r) => {
  const idx = new Set();
  for (const a of anchorsIn(r.text + " " + (r.governs ?? ""), k)) {
    if (a.kind === "file" && a.id.endsWith("/")) { for (const f of all) if (f.startsWith(a.id) && !isTest(f)) idx.add(f); }
    else if (a.kind === "file") idx.add(a.id);
    else if (a.kind === "function") for (const f of k.fnFiles.get(String(a.id).split(".").pop()) ?? []) if (!isTest(f)) idx.add(f);
  }
  const graph = [...reach].filter(([, set]) => [...idx].some((f) => set.has(f))).map(([seed]) => seed);
  const stems = new Set([...idx].map(stem));
  const dirs = new Set([...idx].map((f) => f.split("/").slice(0, -1).join("/")));
  const beside = all.filter((f) => isTest(f) && stems.has(stem(f)) && (f.endsWith(".py") || dirs.has(f.split("/").slice(0, -1).join("/"))));
  return { id: r.id, index: idx.size, graph, beside };
});
process.stdout.write(JSON.stringify({ testFiles: reach.size, rows }));
"""


def pool(repo: str) -> list:
    rows = [r for r in json.loads((BENCH / "results" / "h018" / "bindable.json").read_text())
            if r["repo"] == repo and r["label_class"] == "bindable"]
    gov = {}
    for line in (BENCH / "outside" / "invariants" / f"{repo}.md").read_text().splitlines():
        if re.match(r"^\| I\d\d ", line):
            cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
            gov[cells[0]] = cells[6] if len(cells) > 6 else ""
    out = []
    for r in rows:
        labelled = TEST_PATH.findall(r["enforced_by"])
        if labelled:
            out.append({"id": r["id"], "text": r["rule"], "governs": gov.get(r["id"], ""), "labelled": labelled})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vg", type=Path, required=True)
    ap.add_argument("--repo", action="append", choices=REPOS)
    a = ap.parse_args()
    res, tot = {}, []
    for repo in a.repo or REPOS:
        rules = pool(repo)
        tree = home() / "calibration" / repo / "work"
        p = subprocess.run(["systemd-run", "--user", "--scope", "-q", "-p", "MemoryMax=12G", "-p", "MemorySwapMax=0",
                            "node", "--max-old-space-size=10000", "--experimental-strip-types", "--no-warnings", "--input-type=module",
                            "-e", DUMP, str(a.vg.resolve()), str(tree)], input=json.dumps(rules), capture_output=True, text=True, timeout=7200)
        if p.returncode:
            raise SystemExit(f"{repo}: {p.stderr[-1500:]}")
        d = json.loads(p.stdout)
        rows = []
        for r, src in zip(d["rows"], rules):
            lab = set(src["labelled"])
            union = sorted(set(r["graph"]) | set(r["beside"]))
            rows.append({"id": r["id"], "labelled": src["labelled"], "index": r["index"], "graph_n": len(r["graph"]), "beside_n": len(r["beside"]),
                         "union_n": len(union), "graph_hit": bool(lab & set(r["graph"])), "beside_hit": bool(lab & set(r["beside"])),
                         "union_hit": bool(lab & set(union))})
        res[repo] = {"test_files_with_threads": d["testFiles"], "rows": rows}
        tot += rows
        n = len(rows)
        print(f"{repo}: {n} rules; index non-empty {sum(r['index'] > 0 for r in rows)}; graph hit {sum(r['graph_hit'] for r in rows)} "
              f"(median {statistics.median([r['graph_n'] for r in rows])} candidates); beside hit {sum(r['beside_hit'] for r in rows)} "
              f"(median {statistics.median([r['beside_n'] for r in rows])}); union hit {sum(r['union_hit'] for r in rows)} "
              f"(median {statistics.median([r['union_n'] for r in rows])}); test files with a thread {d['testFiles']}", flush=True)
    n = len(tot)
    print(f"ALL: {n} rules; index non-empty {sum(r['index'] > 0 for r in tot)} ({100 * sum(r['index'] > 0 for r in tot) / n:.0f}%); "
          f"graph {sum(r['graph_hit'] for r in tot)} ({100 * sum(r['graph_hit'] for r in tot) / n:.0f}%), "
          f"beside {sum(r['beside_hit'] for r in tot)} ({100 * sum(r['beside_hit'] for r in tot) / n:.0f}%), "
          f"union {sum(r['union_hit'] for r in tot)} ({100 * sum(r['union_hit'] for r in tot) / n:.0f}%); "
          f"median candidates graph {statistics.median([r['graph_n'] for r in tot])}, beside {statistics.median([r['beside_n'] for r in tot])}, "
          f"union {statistics.median([r['union_n'] for r in tot])}")
    out = BENCH / "results" / "h019" / "step1.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(res, indent=1))
    print(f"-> {out}")


if __name__ == "__main__":
    main()
