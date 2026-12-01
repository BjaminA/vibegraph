#!/usr/bin/env python3
"""h016 test 1: how many human-sourced rules sit on a crucial point the IR holds.
Zero tokens, no model. The matcher is the product's own (`anchorsIn` over the
facts `knownOf` builds, src/server/rule_harvest.ts), not one written for the test.

  python3 bench/structural_reach.py --vg <VibeGraph checkout exporting knownOf> [--repo NAME ...] [--json]

Per rule (bench/hypotheses/h016-structural-rules.md, fixed 2026-11-18):
- A anchored: anchorsIn(Rule text) is not empty (Rule + Governs reported beside it);
- B at a crucial point: an anchor is a funnel, a boundary tool, a route, an entry,
  a payload key, configuration or a data-zone writer;
- C derived: a census candidate at the same commit has a subject meeting an anchor.
"""

import argparse
import json
import random
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import home  # noqa: E402

BENCH = Path(__file__).resolve().parent
REPOS = ["openai__openai-agents-python", "pydantic__pydantic-ai", "PrefectHQ__fastmcp", "honojs__hono"]

DUMP = r"""
import fs from "node:fs";
const [vg, tree] = process.argv.slice(1);
const rules = JSON.parse(fs.readFileSync(0, "utf8"));
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { buildStackIndex } = await import(vg + "/src/server/stack.ts");
const { buildCrossingIndex } = await import(vg + "/src/server/crossings.ts");
const { archModelForEnvelope } = await import(vg + "/src/server/arch_envelope.ts");
const { censusAt } = await import(vg + "/src/server/project_direction.ts");
const { knownOf, anchorsIn } = await import(vg + "/src/server/rule_harvest.ts");
const { effectFromRole } = await import(vg + "/src/shared/stack_attribution.ts");

const mark = (m) => process.stderr.write(`[stage] ${m} ${Math.round(process.memoryUsage().rss/1e6)} MB
`);
const { envelope: env } = loadEnvelope(tree, null, pipelineHere(tree), { cache: true });
mark("envelope");
const stack = buildStackIndex(env, tree);
const k = knownOf(env.files, stack, env.entryPoints ?? []);
mark("known");
let cands = [], censusError = null;
try {
  const model = archModelForEnvelope(env, stack, buildCrossingIndex(env), tree, undefined, { applyStore: false });
  mark("model");
  cands = censusAt(tree, { stack, model, files: env.files });
  mark("census");
} catch (e) { censusError = String(e?.message ?? e).slice(0, 300); }

const roleOf = new Map(stack.tools.map((t) => [t.tool, t.role]));
const wrapped = new Set([...k.funnels.values()].flatMap((f) => f.wraps ?? []));
const entryFns = new Set((env.entryPoints ?? []).map((e) => String(e.id ?? "").split(":").pop()).filter(Boolean));
const z = k.zones();
const zoneFiles = new Set([...z.files.flatMap((x) => x.writers), ...z.tables.flatMap((x) => x.writers)].map((w) => w.file).filter(Boolean));

function crucial(a) {
  const last = String(a.id).split(".").pop();
  if (a.kind === "file" && k.funnels.has(a.id)) return "funnel";
  if (a.kind === "tool" && wrapped.has(a.id)) return "funnel";
  if (a.kind === "tool" && effectFromRole({ how: "import", role: roleOf.get(a.id) })) return "boundary";
  if (a.kind === "route") return "route";
  if (a.kind === "function" && entryFns.has(last)) return "entry";
  if (a.kind === "key") return "key";
  if (a.kind === "env") return "config";
  if (a.kind === "file" && zoneFiles.has(a.id)) return "zone";
  return null;
}
const covers = (pat, file) => {
  if (!pat || !file) return false;
  const p = String(pat).replace(/^\.\//, "");
  if (p === file) return true;
  const head = p.split("*")[0];
  return p.includes("*") ? file.startsWith(head) : file.startsWith(p.endsWith("/") ? p : p + "/");
};
function censusFor(anchors) {
  const out = [];
  for (const [i, c] of cands.entries()) {
    const ch = c.check ?? {};
    const subjects = [ch.tool, ch.target, ch.before].filter(Boolean).map(String);
    const places = [...(c.files ?? []), ...(ch.files ?? []), ch.writes, ch.outputs, ...(c.evidence ?? []).map((e) => String(e).split(":")[0])].filter(Boolean);
    const hit = anchors.some((a) => {
      if (a.kind === "tool") return subjects.includes(a.id);
      if (a.kind === "function") return subjects.some((s) => s.split(".").pop() === String(a.id).split(".").pop());
      if (a.kind === "file") return places.some((p) => covers(p, a.id.replace(/\/$/, "")));
      return false;
    });
    if (hit) out.push(i);
  }
  return out;
}
const rows = rules.map((r) => {
  const a = anchorsIn(r.text, k), g = anchorsIn(r.text + " " + (r.governs ?? ""), k);
  return { id: r.id, anchors: a, crucial: [...new Set(a.map(crucial).filter(Boolean))],
           anchorsG: g.length, crucialG: [...new Set(g.map(crucial).filter(Boolean))], census: censusFor(a) };
});
process.stdout.write(JSON.stringify({
  files: Object.keys(env.files).length, funnels: k.funnels.size, zoneFiles: zoneFiles.size, entries: entryFns.size,
  census: cands.map((c) => ({ basis: c.basis, text: c.text, check: c.check ?? null })), censusError, rows }));
"""


def rules_of(repo: str) -> list:
    rows = []
    for line in (BENCH / "outside" / "invariants" / f"{repo}.md").read_text().splitlines():
        if not re.match(r"^\| I\d\d ", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        rows.append({"id": cells[0], "text": cells[1], "governs": cells[6] if len(cells) > 6 else ""})
    return rows


def measure(vg: Path, repo: str) -> dict:
    tree = home() / "calibration" / repo / "work"
    rules = rules_of(repo)
    p = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", DUMP, str(vg), str(tree)],
                       input=json.dumps(rules), capture_output=True, text=True, timeout=7200)
    if p.returncode:
        raise SystemExit(f"{repo}: {p.stderr[-2000:]}")
    d = json.loads(p.stdout)
    for r, src in zip(d["rows"], rules):
        r["text"] = src["text"]
    return d


def summary(repo: str, d: dict) -> dict:
    rows = d["rows"]
    kinds = {}
    for r in rows:
        for c in r["crucial"]:
            kinds[c] = kinds.get(c, 0) + 1
    return {"repo": repo, "rules": len(rows), "A": sum(bool(r["anchors"]) for r in rows),
            "A_with_governs": sum(bool(r["anchorsG"]) for r in rows),
            "B": sum(bool(r["crucial"]) for r in rows), "B_with_governs": sum(bool(r["crucialG"]) for r in rows),
            "C": sum(bool(r["census"]) for r in rows), "B_kinds": kinds,
            "census_candidates": len(d["census"]), "census_error": d["censusError"],
            "files": d["files"], "funnels": d["funnels"], "zone_files": d["zoneFiles"], "entries": d["entries"]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vg", type=Path, required=True)
    ap.add_argument("--repo", action="append", choices=REPOS)
    ap.add_argument("--out", type=Path, default=BENCH / "results" / "h016" / "test1.json")
    ap.add_argument("--sample", type=int, default=30, help="B rules drawn for the matcher check (seed 16)")
    a = ap.parse_args()
    out = {"vg": subprocess.run(["git", "-C", str(a.vg), "rev-parse", "--short=12", "HEAD"], capture_output=True, text=True).stdout.strip(),
           "repos": {}}
    for repo in a.repo or REPOS:
        d = measure(a.vg, repo)
        out["repos"][repo] = {"summary": summary(repo, d), "rows": d["rows"], "census": d["census"]}
        s = out["repos"][repo]["summary"]
        print(f"{repo}: {s['rules']} rules; A {s['A']} (with Governs {s['A_with_governs']}); B {s['B']} "
              f"(with Governs {s['B_with_governs']}) {s['B_kinds']}; C {s['C']}; census {s['census_candidates']}"
              f"{' ERROR ' + s['census_error'] if s['census_error'] else ''}; files {s['files']}", flush=True)
    tot = {k: sum(r["summary"][k] for r in out["repos"].values()) for k in ("rules", "A", "A_with_governs", "B", "B_with_governs", "C")}
    out["total"] = tot
    print(f"TOTAL: {tot}")
    pool = [(repo, r) for repo, v in out["repos"].items() for r in v["rows"] if r["crucial"]]
    random.Random(16).shuffle(pool)
    out["judge_sample"] = [{"repo": repo, "id": r["id"], "text": r["text"], "anchors": r["anchors"], "crucial": r["crucial"]}
                           for repo, r in pool[:a.sample]]
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(out, indent=1))
    print(f"-> {a.out}")


if __name__ == "__main__":
    main()
