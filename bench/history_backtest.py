#!/usr/bin/env python3
"""h016 test 2: replay the census's rules over a year of a repository's history.
Zero tokens. Nothing of the repository is run: VibeGraph parses it.

  python3 bench/history_backtest.py --vg <VibeGraph checkout> --repo mealie|rallly [--samples 120]
  python3 bench/history_backtest.py --report [--repo ...]

Fixed in bench/hypotheses/h016-structural-rules.md (2026-11-18): C0 is the
first-parent commit at or before the pin minus 365 days; at most 120
first-parent commits from C0 to the pin, evenly spaced, both ends included;
the candidates are every census candidate at C0 that carries a check, converted
to a rule the way `direction` does (kind invariant, scope all), kept only if it
reads pass at C0; each is checked at every sample by checkStatedRules (the
evaluator `check` and the Rules panel use).
"""

import argparse
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import home  # noqa: E402

BENCH = Path(__file__).resolve().parent
REPOS = {  # pinned 2026-11-18, recorded in h016 before any census
    "mealie": {"mirror": "mealie.git", "branch": "mealie-next", "pin": "4b44fc6d5640"},
    "rallly": {"mirror": "rallly.git", "branch": "main", "pin": "baff1f07fd17"},
}

DRIVER = r"""
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const [vg, work, samplesFile, outFile] = process.argv.slice(1);
const samples = JSON.parse(fs.readFileSync(samplesFile, "utf8"));
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { buildStackIndex } = await import(vg + "/src/server/stack.ts");
const { buildCrossingIndex } = await import(vg + "/src/server/crossings.ts");
const { archModelForEnvelope } = await import(vg + "/src/server/arch_envelope.ts");
const { censusAt } = await import(vg + "/src/server/project_direction.ts");
const { checkStatedRules } = await import(vg + "/src/server/constraint_report.ts");
const git = (...a) => execFileSync("git", a, { cwd: work, stdio: ["ignore", "pipe", "pipe"] }).toString();
const done = fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
let constraints = done.length ? done[0].constraints : null;
for (const [i, s] of samples.entries()) {
  if (done.some((d) => d.i === i)) continue;
  const t0 = Date.now();
  git("checkout", "-q", "-f", s.sha); git("clean", "-q", "-fdx");
  const loaded = loadEnvelope(work, null, pipelineHere(work), { cache: true });
  const env = loaded.envelope;
  const stack = buildStackIndex(env, work);
  const line = { i, sha: s.sha, date: s.date, files: Object.keys(env.files).length };
  if (!constraints) {
    const model = archModelForEnvelope(env, stack, buildCrossingIndex(env), work, undefined, { applyStore: false });
    const cands = censusAt(work, { stack, model, files: env.files }).filter((c) => c.check);
    constraints = cands.map((c, j) => ({ id: `k${j + 1}`, kind: "invariant", text: c.text, scope: { all: true }, source: "human",
      createdAt: "", check: c.check, basis: c.basis }));
    line.constraints = constraints;
  }
  const report = checkStatedRules({ envelope: env, root: work, stack, parseErrors: loaded.parseErrors ?? null,
    constraints: constraints.map(({ basis, ...c }) => c) });
  line.verdicts = Object.fromEntries(report.results.map((r) => [r.id, { v: r.verdict, n: r.offenders.length, o: r.offenders.slice(0, 5), why: r.reason.slice(0, 200) }]));
  line.seconds = Math.round((Date.now() - t0) / 1000);
  fs.appendFileSync(outFile, JSON.stringify(line) + "\n");
  process.stdout.write(`${i + 1}/${samples.length} ${s.sha.slice(0, 10)} ${s.date} ${line.seconds}s\n`);
}
"""


def git(*a, cwd=None) -> str:
    return subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout


def samples_of(repo: dict, n: int) -> list:
    m = str(home() / "mirrors" / repo["mirror"])
    pin_date = dt.datetime.fromisoformat(git("-C", m, "log", "-1", "--format=%cI", repo["pin"]).strip())
    before = (pin_date - dt.timedelta(days=365)).isoformat()
    c0 = git("-C", m, "rev-list", "--first-parent", "-1", f"--before={before}", repo["pin"]).strip()
    chain = git("-C", m, "rev-list", "--first-parent", "--reverse", "--format=%H %cs", f"{c0}^..{repo['pin']}").split("\n")
    rows = [x.split() for x in chain if x and not x.startswith("commit ")]
    if len(rows) > n:
        idx = sorted({round(k * (len(rows) - 1) / (n - 1)) for k in range(n)})
        rows = [rows[k] for k in idx]
    return [{"sha": a, "date": b} for a, b in rows]


def run(vg: Path, name: str, n: int) -> Path:
    repo = REPOS[name]
    base = home() / "h016" / name
    work, out = base / "work", base / "verdicts.jsonl"
    base.mkdir(parents=True, exist_ok=True)
    if not work.exists():
        git("clone", "-q", "--shared", str(home() / "mirrors" / repo["mirror"]), str(work))
    s = samples_of(repo, n)
    (base / "samples.json").write_text(json.dumps(s))
    print(f"{name}: C0 {s[0]['sha'][:12]} ({s[0]['date']}) to pin {s[-1]['sha'][:12]} ({s[-1]['date']}), {len(s)} samples", flush=True)
    # capped in its own scope: a runaway parse is killed alone, never WSL with it
    # (h016 test 1's pydantic-ai run took WSL down, 2026-11-18)
    subprocess.run(["systemd-run", "--user", "--scope", "-q", "-p", "MemoryMax=10G", "-p", "MemorySwapMax=0",
                    "node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", DRIVER,
                    str(vg), str(work), str(base / "samples.json"), str(out)], check=True)
    return out


def report(name: str) -> dict:
    lines = [json.loads(x) for x in (home() / "h016" / name / "verdicts.jsonl").read_text().splitlines() if x.strip()]
    lines.sort(key=lambda x: x["i"])
    cons = {c["id"]: c for c in lines[0]["constraints"]}
    out = {"repo": name, "samples": len(lines), "candidates": len(cons), "rules": []}
    for cid, c in cons.items():
        seq = [(ln["sha"][:12], ln["date"], ln["verdicts"].get(cid, {}).get("v")) for ln in lines]
        first = seq[0][2]
        traj = "not-a-candidate" if first != "pass" else "held"
        catches = []
        if first == "pass":
            vi = [k for k, x in enumerate(seq) if x[2] == "violated"]
            if vi:
                after = [k for k in range(vi[0], len(seq)) if seq[k][2] == "pass"]
                if seq[-1][2] == "violated":
                    traj = "drifted"
                elif after:
                    traj = "caught"
                    # every violated run that a later pass ended
                    k = 0
                    while k < len(seq):
                        if seq[k][2] == "violated":
                            j = k
                            while j < len(seq) and seq[j][2] == "violated":
                                j += 1
                            if j < len(seq) and seq[j][2] == "pass":
                                catches.append({"violated_at": seq[k][:2], "passed_again_at": seq[j][:2]})
                            k = j
                        else:
                            k += 1
                else:
                    traj = "lost"
            elif seq[-1][2] == "unverifiable":
                traj = "lost"
        out["rules"].append({"id": cid, "basis": c.get("basis", ""), "kind": c.get("basis", "").split(":")[0],
                             "verb": (c.get("check") or {}).get("rule"), "text": c["text"], "at_C0": first,
                             "trajectory": traj, "catches": catches,
                             "timeline": "".join({"pass": ".", "violated": "X", "unverifiable": "?"}.get(x[2], "-") for x in seq)})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vg", type=Path)
    ap.add_argument("--repo", action="append", choices=sorted(REPOS))
    ap.add_argument("--samples", type=int, default=120)
    ap.add_argument("--report", action="store_true")
    a = ap.parse_args()
    names = a.repo or sorted(REPOS)
    if not a.report:
        for name in names:
            run(a.vg, name, a.samples)
    res = {name: report(name) for name in names}
    dest = BENCH / "results" / "h016" / "test2.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(res, indent=1))
    kinds = {}
    for r in res.values():
        for x in r["rules"]:
            if x["at_C0"] != "pass":
                continue
            k = kinds.setdefault(x["kind"], {"candidates": 0, "held": 0, "caught": 0, "drifted": 0, "lost": 0})
            k["candidates"] += 1
            k[x["trajectory"]] += 1
    for name, r in res.items():
        print(f"{name}: {r['samples']} samples, {r['candidates']} census candidates with a check, "
              f"{sum(x['at_C0'] == 'pass' for x in r['rules'])} pass at C0")
        for x in r["rules"]:
            print(f"  {x['id']} {x['basis'][:40]:40} C0 {x['at_C0']:12} {x['trajectory']:15} {x['timeline']}")
    for k, v in sorted(kinds.items()):
        earns = v["caught"] >= 2 and v["caught"] >= v["drifted"]
        print(f"KIND {k}: {v}  -> {'EARNS a skill' if earns else 'does not earn a skill'}")
    print(f"-> {dest}")


if __name__ == "__main__":
    main()
