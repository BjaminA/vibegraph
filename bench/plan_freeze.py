#!/usr/bin/env python3
"""h034 step 1: for each sampled pull request, what the plan reads at its base, frozen. Zero tokens; no project code runs.

  python3 bench/plan_freeze.py --repo <bare clone> --prs <gh json with mergeCommit> --texts <gh json with title, body> --every N --out <dir>

Resumable: one <number>.json.gz per pull request. Rules: bench/hypotheses/h034-empty-plans.md.
"""
import argparse
import gzip
import json
import subprocess
from pathlib import Path

VG = Path(__file__).resolve().parent.parent
DRIVER = r"""
import fs from "node:fs";
const [vg, work, out] = process.argv.slice(1);
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { envelope: env } = loadEnvelope(work, null, pipelineHere(work), { cache: true });
const keep = ["id", "kind", "label", "file", "irNodeId", "qualifiedTarget", "receiverBoundFrom"];
const threads = env.threads.map((t) => ({ seed: t.seed, entryPointId: t.entryPointId, filesReached: t.filesReached,
  nodes: t.nodes.map((n) => Object.fromEntries(keep.filter((k) => n[k] != null).map((k) => [k, n[k]]))), edges: [] }));
const defs = Object.fromEntries(Object.entries(env.files).map(([f, ir]) => [f,
  ir.nodes.filter((n) => /^(function_def|class_def)$/.test(n.type) && n.name).map((n) => n.name)]));
fs.writeFileSync(out, JSON.stringify({ threads, defs, entryPoints: env.entryPoints.map(({ id, kind, file, irNodeId }) => ({ id, kind, file, irNodeId })) }));
"""


def main():
    ap = argparse.ArgumentParser()
    for a in ("--repo", "--prs", "--texts", "--out"):
        ap.add_argument(a, required=True)
    ap.add_argument("--every", type=int, required=True)
    a = ap.parse_args()
    repo, out = Path(a.repo).resolve(), Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    tree, tmp = out / "tree", out / "facts.json"

    def git(*args):
        return subprocess.run(["git", "--git-dir", str(repo), "-c", "core.quotepath=off", *args], check=True, capture_output=True, text=True, errors="replace").stdout

    text = {p["number"]: p for p in json.load(open(a.texts))}
    prs = sorted((p for p in json.load(open(a.prs)) if p["baseRefName"] == "main"), key=lambda p: p["mergedAt"], reverse=True)[:: a.every]
    for i, p in enumerate(prs):
        dst = out / f"{p['number']}.json.gz"
        if dst.exists():
            continue
        head = p["headRefOid"]
        base = git("merge-base", head, p["mergeCommit"]["oid"] + "^1").strip()
        if not tree.exists():
            git("worktree", "add", "-f", "--detach", str(tree), base)
        subprocess.run(["git", "-C", str(tree), "checkout", "-q", "-f", base], check=True)
        subprocess.run(["git", "-C", str(tree), "clean", "-q", "-fdx"], check=True)
        tmp.unlink(missing_ok=True)
        r = subprocess.run(["node", "--max-old-space-size=6000", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", DRIVER, str(VG), str(tree), str(tmp)], cwd=VG, capture_output=True, text=True)
        if r.returncode or not tmp.exists():
            print(f"{i + 1}/{len(prs)} FAILED {r.stderr[-300:]}", flush=True)
            continue
        d = json.loads(tmp.read_text())
        d |= {"number": p["number"], "title": text[p["number"]]["title"], "body": text[p["number"]]["body"] or "",
              "tracked": git("ls-tree", "-r", "--name-only", base).splitlines(),
              "changed": git("diff", "--no-renames", "--name-only", "--diff-filter=MD", base, head).splitlines()}
        with gzip.open(str(dst) + ".tmp", "wt") as fh:
            json.dump(d, fh)
        Path(str(dst) + ".tmp").rename(dst)
        print(f"{i + 1}/{len(prs)} {len(d['defs'])} files, {len(d['threads'])} threads, {len(d['changed'])} changed", flush=True)


if __name__ == "__main__":
    main()
