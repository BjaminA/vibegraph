#!/usr/bin/env python3
"""h033 step 1: the pairs, their files, and what `git merge-tree` says. Zero tokens; no code is run.

  python3 bench/clash_pairs.py --repo <bare clone holding refs/pull/*> --prs <gh pr list json> --out <pairs.json> [--own]

`--own` also excludes this repository's regenerated fixtures. Rules: bench/hypotheses/h033-clash-backtest.md.
"""
import argparse
import json
import re
import subprocess

CODE = re.compile(r"\.(py|ts|tsx|js|jsx|mjs|cjs|sh|bash|sql|cpp|cc|h|hpp|rs)$")
OUT = re.compile(r"(^|/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|CHANGELOG[^/]*)$"
                 r"|(^|/)(dist|build|vendor|node_modules|archives?)/|(^|/)docs/history/|\.generated\.|\.min\.|\.snap$")
OWN = re.compile(r"^test/fixtures/.*\.json$")


def main():
    ap = argparse.ArgumentParser()
    for a in ("--repo", "--prs", "--out"):
        ap.add_argument(a, required=True)
    ap.add_argument("--own", action="store_true")
    a = ap.parse_args()

    def git(*args, ok=(0,)):
        r = subprocess.run(["git", "--git-dir", a.repo, "-c", "core.quotepath=off", *args], capture_output=True, text=True)
        if r.returncode not in ok:
            raise RuntimeError(f"git {args}: {r.stderr[:300]}")
        return r.returncode, r.stdout

    def counted(f):
        return bool(CODE.search(f)) and not OUT.search(f) and not (a.own and OWN.search(f))

    def ancestor(x, y):
        return git("merge-base", "--is-ancestor", x, y, ok=(0, 1))[0] == 0

    prs = sorted((p for p in json.load(open(a.prs)) if p["baseRefName"] == "main"), key=lambda p: p["number"])
    pairs = []
    for i, p in enumerate(prs):
        for q in prs[i + 1:]:
            if not (p["createdAt"] < q["mergedAt"] and q["createdAt"] < p["mergedAt"]):
                continue
            A, B = p["headRefOid"], q["headRefOid"]
            if ancestor(A, B) or ancestor(B, A):
                continue
            M = git("merge-base", A, B)[1].strip()
            files = {}
            for side, sha in (("a", A), ("b", B)):
                rows = [r.split("\t", 1) for r in git("diff", "--no-renames", "--name-status", M, sha)[1].splitlines()]
                files[side] = [f for s, f in rows if s != "A" and counted(f)]
                files[side + "_new"] = [f for s, f in rows if s == "A" and counted(f)]
            code, out = git("merge-tree", "--write-tree", "--name-only", "--no-messages", A, B, ok=(0, 1))
            lines = out.splitlines()
            conflicts = sorted(set(l for l in lines[1:] if l)) if code else []
            truth = "TEXT" if any(counted(f) for f in conflicts) else "undecided" if conflicts else None
            merged = None
            if not code:
                merged = git("-c", "user.name=h033", "-c", "user.email=h033@localhost", "commit-tree", lines[0], "-p", A, "-p", B, "-m", "h033")[1].strip()
            pairs.append({"a": p["number"], "b": q["number"], "A": A, "B": B, "M": M, "merged": merged,
                          "truth": truth, "conflicts": conflicts, "files": files})
    json.dump(pairs, open(a.out, "w"), indent=1)
    t = lambda v: sum(x["truth"] == v for x in pairs)
    clean = [x for x in pairs if x["merged"]]
    print(f"{len(pairs)} pairs: TEXT {t('TEXT')}, conflict only outside code {t('undecided')}, merge clean {len(clean)}")
    print(f"clean pairs where a side changes no counted file: {sum(not (x['files']['a'] + x['files']['a_new']) or not (x['files']['b'] + x['files']['b_new']) for x in clean)}")
    print(f"trees to test: {len({s for x in clean for s in (x['A'], x['B'], x['M'], x['merged'])})}")


if __name__ == "__main__":
    main()
