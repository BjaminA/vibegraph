#!/usr/bin/env python3
"""h033 step 2: run the test files of every tree a clean pair needs, then say MEANING, NONE or not decided.

  python3 bench/clash_truth.py run  --repo <bare> --pairs <pairs.json> --work <dir> --kind own|field [--jobs 2] [--limit N]
  python3 bench/clash_truth.py read --pairs <pairs.json> --work <dir> [--out <truth.json>]

Tests run in a container with no network and no secrets. Installing is a separate container that has a
network and still no secrets. A finished tree is never run again, so stop and start at will; while
<dir>/PAUSE exists no new tree starts. Rules: bench/hypotheses/h033-clash-backtest.md.
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock

IMAGE = os.environ.get("H033_IMAGE", "vgbench:h013")
PKGS = json.loads(os.environ.get("H033_PACKAGES", "{}"))  # {"dir": "vitest"|"node"|"<command>"}, the private project's layout
NATIVE = os.environ.get("H033_NATIVE", "")                # native modules to rebuild, by name
LOCK = Lock()

# In the container: every package in /spec.json, one JSON object of file -> green on stdout's last line.
INNER = r"""
import json, os, re, subprocess, sys, concurrent.futures as cf
os.chdir('/tmp/w'); spec = json.load(open('/out/spec.json')); res = {}; extra = {}
sh = lambda c, cwd, t: subprocess.run(['timeout', str(t), *c], cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True, text=True, errors='replace')
def one(d, f):
    return d + '/' + f, sh(['node', '--test', f], d, 300).returncode == 0
if spec['kind'] == 'own':
    b = sh(['npm', 'run', 'build'], '.', 600); extra['build'] = b.returncode
only = set(spec.get('only') or [])
for d, how in spec['packages'].items():
    if not os.path.isdir(d): continue
    ls = [f for f in sh(['git', 'ls-files'], d, 60).stdout.splitlines() if re.search(r'\.test\.(mjs|cjs|js|ts|tsx)$', f)]
    if spec['kind'] == 'own': ls = [f for f in ls if re.match(r'test/[^/]+\.test\.mjs$', f)]
    if only: ls = [f for f in ls if d + '/' + f in only]
    if how == 'node':
        with cf.ThreadPoolExecutor(spec['cpus']) as ex: res.update(dict(ex.map(lambda f: one(d, f), ls)))
    elif how == 'vitest':
        if not ls: continue
        o = '/tmp/v.json'
        if os.path.exists(o): os.remove(o)
        r = sh(['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=json', '--outputFile=' + o, *(ls if only else [])], d, 1500)
        if not os.path.exists(o): extra['no-run ' + d] = (r.stderr or r.stdout)[-400:]; continue
        base = os.path.realpath(d) + '/'
        for t in json.load(open(o))['testResults']: res[d + '/' + t['name'].replace(base, '')] = t['status'] == 'passed'
    elif not only or d + '/(suite)' in only:
        res[d + '/(suite)'] = sh(how.split(), d, 600).returncode == 0
    if spec.get('types') and not only and os.path.exists(d + '/tsconfig.json') and os.path.exists(d + '/node_modules/typescript'):
        t = sh(['node', '--max-old-space-size=4096', 'node_modules/typescript/bin/tsc', '--noEmit', '-p', '.'], d, 600)
        extra['types ' + d] = sorted({re.sub(r'\(\d+,\d+\)', '', l) for l in t.stdout.splitlines() if ' error TS' in l}) if t.returncode in (0, 1, 2) else None
json.dump({'files': res, 'extra': extra}, open('/out/result.json', 'w'))
"""


def sh(*a, **k):
    return subprocess.run(a, capture_output=True, text=True, **k)


def modules(work, repo, sha, d, kind):
    """The package's node_modules, installed once for each lockfile. None when there is no lockfile; raises when it fails."""
    p = "" if d == "." else d + "/"
    get = lambda f: subprocess.run(["git", "--git-dir", repo, "show", f"{sha}:{p}{f}"], capture_output=True).stdout
    lock, pkg = get("package-lock.json"), get("package.json")
    if not lock:
        return None
    # npm ci needs both, and only their dependency lists matter
    deps = {k: v for k, v in json.loads(pkg).items() if "ependenc" in k or k in ("overrides", "workspaces")}
    key = hashlib.sha256(lock + json.dumps(deps, sort_keys=True).encode()).hexdigest()[:16]
    dst = work / "nm" / key
    with LOCK:
        if (dst / "ok").exists():
            return dst / "node_modules"
        if (dst / "failed").exists():
            raise RuntimeError("install failed")
        shutil.rmtree(dst, ignore_errors=True)
        dst.mkdir(parents=True)
        (dst / "package-lock.json").write_bytes(lock)
        (dst / "package.json").write_bytes(pkg)
        native = " ".join(f"&& ([ ! -d node_modules/{n} ] || npm rebuild {n})" for n in NATIVE.split())
        r = sh("docker", "run", "--rm", "--user", f"{os.getuid()}:{os.getgid()}", "-e", "HOME=/tmp", "--entrypoint", "sh",
               "-v", f"{dst}:/p", "-w", "/p", IMAGE, "-c", f"npm ci --ignore-scripts --no-audit --no-fund {native}")
        (dst / ("ok" if r.returncode == 0 else "failed")).write_text(r.stdout[-2000:] + r.stderr[-2000:])
        if r.returncode:
            raise RuntimeError("install failed")
        return dst / "node_modules"


def run_tree(a, sha, turn=0, only=None):
    out = a.work / "results" / f"{sha}-{turn}.json"
    if out.exists() and not only:
        return
    tmp = a.work / "tmp" / f"{sha}-{turn}"
    shutil.rmtree(tmp, ignore_errors=True)
    (tmp / "out").mkdir(parents=True)
    t0 = time.time()
    own = a.kind == "own"
    packages = {".": "node"} if own else PKGS
    try:
        r = sh("git", "clone", "-q", "--shared", "--no-checkout", a.repo, str(tmp / "w"))
        r = r if r.returncode else sh("git", "-C", str(tmp / "w"), "checkout", "-q", "--detach", sha)
        if r.returncode:
            raise RuntimeError(r.stderr[:300])
        mounts = []
        for d in packages:
            if (tmp / "w" / d).is_dir():
                nm = modules(a.work, a.repo, sha, d, a.kind)
                if nm:
                    (tmp / "w" / d / "node_modules").mkdir(exist_ok=True)
                    mounts += ["-v", f"{nm}:{os.path.normpath('/tmp/w/' + d)}/node_modules:ro"]
        if own:
            (tmp / "w" / ".pydeps").mkdir()
            mounts += ["-v", f"{a.pydeps}:/tmp/w/.pydeps:ro"]
        (tmp / "out" / "spec.json").write_text(json.dumps({"kind": a.kind, "packages": packages, "types": not own, "cpus": a.cpus, "only": only}))
        r = sh("docker", "run", "--rm", "--network", "none", "--memory", "6g", "--cpus", str(a.cpus), "--user", f"{os.getuid()}:{os.getgid()}",
               "-e", "HOME=/tmp/home", "-e", "GIT_CONFIG_COUNT=2", "-e", "GIT_CONFIG_KEY_0=user.email", "-e", "GIT_CONFIG_VALUE_0=t@localhost",
               "-e", "GIT_CONFIG_KEY_1=user.name", "-e", "GIT_CONFIG_VALUE_1=t", "--label", "h033", "--entrypoint", "sh",
               "-v", f"{tmp / 'w'}:/tmp/w", "-v", f"{tmp / 'out'}:/out", "-v", f"{a.repo}:{a.repo}:ro", *mounts, IMAGE,
               "-c", "mkdir -p /tmp/home && exec python3 -c \"$0\"", INNER)
        got = tmp / "out" / "result.json"
        if not got.exists():
            raise OSError(f"container died ({r.returncode}): {r.stderr[-300:]}")  # not a finding: run it again next time
        res = json.loads(got.read_text())
    except RuntimeError as e:
        res = {"files": None, "why": str(e)}
    res["seconds"] = round(time.time() - t0)
    if only:
        shutil.rmtree(tmp, ignore_errors=True)
        return res["files"]
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(res))
    shutil.rmtree(tmp, ignore_errors=True)


def load(work, sha):
    p = work / "results" / f"{sha}-0.json"
    return json.loads(p.read_text())["files"] if p.exists() else "missing"


def again(a, sha, files):
    """Two more runs of these files on this tree, kept beside the first. True for a file means green each time."""
    p = a.work / "results" / f"{sha}-again.json"
    kept = json.loads(p.read_text()) if p.exists() else {}
    need = [f for f in files if f not in kept]
    if need and a.kind:
        runs = [run_tree(a, sha, t, need) or {} for t in (1, 2)]
        for f in need:
            kept[f] = [r.get(f) for r in runs]
        p.write_text(json.dumps(kept))
    return {f: kept.get(f) for f in files}


def judge(a, p):
    if p["truth"]:
        return {"truth": p["truth"]}
    t = {k: load(a.work, p[k]) for k in ("M", "A", "B", "merged")}
    if any(v == "missing" for v in t.values()):
        return {"truth": "not run"}
    if any(v is None for v in t.values()):
        return {"truth": "undecided", "why": "a tree does not install"}
    if not t["merged"]:
        return {"truth": "undecided", "why": "no test files"}
    M = t["M"]
    for k in ("A", "B"):
        bad = [f for f, ok in t[k].items() if not ok and M.get(f, True)]
        if bad:
            r = again(a, p[k], bad)
            if any(v is None for v in r.values()):
                return {"truth": "not run"}
            if any(not any(v) for v in r.values()):
                return {"truth": "undecided", "why": "a side's own tests fail"}
    sides = lambda f: [k for k in ("A", "B") if f in t[k]]
    hit = [f for f, ok in t["merged"].items() if not ok and M.get(f, True) and sides(f) and all(t[k][f] for k in sides(f))]
    if hit:
        red = again(a, p["merged"], hit)
        side = {k: again(a, p[k], [f for f in hit if f in t[k]]) for k in ("A", "B")}
        if any(v is None for d in (red, *side.values()) for v in d.values()):
            return {"truth": "not run"}
        hit = [f for f in hit if not any(red[f]) and all(all(side[k][f]) for k in sides(f))]
    return {"truth": "MEANING", "files": hit} if hit else {"truth": "NONE"}


def types(a, p):
    """Secondary: a type error on the merged tree that neither side has."""
    get = lambda s: json.loads((a.work / "results" / f"{s}-0.json").read_text()).get("extra", {})
    try:
        x = {k: get(p[k]) for k in ("A", "B", "merged")}
    except (OSError, TypeError):
        return None
    keys = [k for k in x["merged"] if k.startswith("types ")]
    if any(x[s].get(k, []) is None for s in x for k in keys):
        return None
    return sum(len(set(x["merged"][k]) - set(x["A"].get(k) or []) - set(x["B"].get(k) or [])) for k in keys)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["run", "read"])
    ap.add_argument("--repo")
    ap.add_argument("--pairs", required=True)
    ap.add_argument("--work", required=True, type=lambda s: Path(s).resolve())
    ap.add_argument("--kind", choices=["own", "field"])
    ap.add_argument("--pydeps")
    ap.add_argument("--jobs", type=int, default=2)
    ap.add_argument("--cpus", type=int, default=3)
    ap.add_argument("--limit", type=int)
    ap.add_argument("--out")
    a = ap.parse_args()
    pairs = json.load(open(a.pairs))
    if a.what == "run":
        a.repo = os.path.abspath(a.repo)
        trees = list(dict.fromkeys(s for p in pairs if p["merged"] for s in (p["M"], p["A"], p["B"], p["merged"])))
        todo = [s for s in trees if not (a.work / "results" / f"{s}-0.json").exists()][: a.limit]
        done = [0]

        def go(s):
            while (a.work / "PAUSE").exists():
                time.sleep(5)
            try:
                run_tree(a, s)
            except OSError as e:
                print(f"left for the next run {s[:10]}: {e}", flush=True)
            done[0] += 1
            print(f"{done[0]}/{len(todo)} {s[:10]} {time.strftime('%H:%M:%S')}", flush=True)

        with ThreadPoolExecutor(a.jobs) as ex:
            list(ex.map(go, todo))
        if a.limit:
            return
    else:
        a.kind = None
    rows = [{"a": p["a"], "b": p["b"], **judge(a, p), "types": types(a, p) if p["merged"] else None} for p in pairs]
    count = {}
    for r in rows:
        k = r["truth"] + (f" ({r['why']})" if r.get("why") else "")
        count[k] = count.get(k, 0) + 1
    print(count, "| new type errors in", sum(bool(r["types"]) for r in rows), "clean pairs")
    if a.out:
        json.dump(rows, open(a.out, "w"), indent=1)


if __name__ == "__main__":
    sys.exit(main())
