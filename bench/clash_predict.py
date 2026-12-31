#!/usr/bin/env python3
"""h033 step 3: what each predictor says of each pair, read at the merge base. Zero tokens; no project code is run.

  python3 bench/clash_predict.py --repo <bare clone> --pairs <pairs.json> --work <dir> --out <preds.json>

(a) share a file, (b) share a folder, (c) one thread reaches a file of each, (d) one side changes a function that a
changed function of the other calls by a resolved edge. Rules: bench/hypotheses/h033-clash-backtest.md.
Resumable: one JSON line per merge base in <work>/bases.jsonl.
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

VG = Path(__file__).resolve().parent.parent
DRIVER = r"""
import fs from "node:fs";
const [vg, work, base] = process.argv.slice(1);
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { envelope: env, parseErrors } = loadEnvelope(work, null, pipelineHere(work), { cache: true });
const tests = new Set(env.entryPoints.filter((e) => e.kind === "test").map((e) => e.id));
const threads = env.threads.map((t) => ({ id: t.entryPointId, test: tests.has(t.entryPointId),
  files: [...new Set([...(t.filesReached ?? []), ...t.nodes.map((n) => n.file).filter(Boolean)])] }));
const files = {};
for (const [f, ir] of Object.entries(env.files)) files[f] = {
  fns: ir.nodes.filter((n) => n.type === "function_def").map((n) => [n.id, n.decoratorLine ?? n.line, n.endLine]),
  refs: ir.edges.filter((e) => e.type === "reference").map((e) => [e.source, e.targetFile ?? f, e.target]) };
fs.writeFileSync(base, JSON.stringify({ threads, files, parseErrors: Object.keys(parseErrors ?? {}).length }));
"""
HUNK = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+")


def main():
    ap = argparse.ArgumentParser()
    for a in ("--repo", "--pairs", "--work", "--out"):
        ap.add_argument(a, required=True)
    a = ap.parse_args()
    repo, work = Path(a.repo).resolve(), Path(a.work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    tree, facts, log = work / "tree", work / "facts.json", work / "bases.jsonl"
    pairs = json.load(open(a.pairs))

    def git(*args):
        return subprocess.run(["git", "--git-dir", str(repo), "-c", "core.quotepath=off", *args], check=True, capture_output=True, text=True, errors="replace").stdout

    def functions(M, sha, touched, files):
        """The functions at M whose span holds a line that `sha` changes."""
        out = set()
        for f in touched:
            if f not in files:
                continue
            for line in git("diff", "--no-renames", "-U0", M, sha, "--", f).splitlines():
                m = HUNK.match(line)
                if not m:
                    continue
                start, n = int(m[1]), int(m[2] if m[2] is not None else 1)
                # n == 0 is an insertion after line `start`: inside a span only when the span goes on past it
                lo, hi = (start, start + n - 1) if n else (start + 1, start)
                out |= {(f, i) for i, s, e in files[f]["fns"] if s <= hi and e >= lo}
        return out

    def calls(callers, callees, files):
        hits = []
        for f, fn in callers:
            for src, tf, target in files[f]["refs"]:
                if (src == fn or src.startswith(fn + "/")) and (tf, target) in callees and (tf, target) != (f, fn):
                    hits.append([f, fn, tf, target])
        return hits

    done = {}
    if log.exists():
        for line in log.read_text().splitlines():
            r = json.loads(line)
            done[r["M"]] = r
    bases = sorted({p["M"] for p in pairs})
    if not tree.exists():
        git("worktree", "add", "-f", "--detach", str(tree), bases[0])
    for i, M in enumerate(bases):
        if M in done:
            continue
        subprocess.run(["git", "-C", str(tree), "checkout", "-q", "-f", M], check=True)
        subprocess.run(["git", "-C", str(tree), "clean", "-q", "-fdx"], check=True)
        facts.unlink(missing_ok=True)
        r = subprocess.run(["node", "--max-old-space-size=6000", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", DRIVER, str(VG), str(tree), str(facts)], cwd=VG, capture_output=True, text=True)
        row = {"M": M, "pairs": {}}
        if r.returncode or not facts.exists():
            row["error"] = r.stderr[-600:]
        else:
            d = json.loads(facts.read_text())
            row |= {"files": len(d["files"]), "threads": len(d["threads"]), "parseErrors": d["parseErrors"]}
            for p in (p for p in pairs if p["M"] == M):
                fa, fb = p["files"]["a"], p["files"]["b"]
                th = [t for t in d["threads"] if set(t["files"]) & set(fa) and set(t["files"]) & set(fb)]
                ga, gb = functions(M, p["A"], fa, d["files"]), functions(M, p["B"], fb, d["files"])
                row["pairs"][f"{p['a']}-{p['b']}"] = {
                    "threads": len(th), "nonTest": sum(not t["test"] for t in th), "smallest": min((len(t["files"]) for t in th), default=0),
                    "fns": [len(ga), len(gb)], "calls": calls(ga, gb, d["files"]) + calls(gb, ga, d["files"]),
                    "unread": len([f for f in {*fa, *fb} if f not in d["files"]])}
        with open(log, "a") as fh:
            fh.write(json.dumps(row) + "\n")
        done[M] = row
        print(f"{i + 1}/{len(bases)} {M[:10]} {'FAILED' if 'error' in row else str(row['files']) + ' files, ' + str(row['threads']) + ' threads'}", flush=True)

    folder = lambda f: f.rpartition("/")[0]
    out = []
    for p in pairs:
        r = done[p["M"]]["pairs"].get(f"{p['a']}-{p['b']}")
        fa, fb = set(p["files"]["a"]), set(p["files"]["b"])
        out.append({"a": p["a"], "b": p["b"], "why": r, "says": {
            "a": bool(fa & fb), "b": bool({folder(f) for f in fa} & {folder(f) for f in fb}),
            "c": None if r is None else r["threads"] > 0, "d": None if r is None else bool(r["calls"])}})
    json.dump(out, open(a.out, "w"), indent=1)
    print({k: sum(o["says"][k] is True for o in out) for k in "abcd"}, "of", len(out), "warned; no reading for", sum(o["why"] is None for o in out))


if __name__ == "__main__":
    main()
