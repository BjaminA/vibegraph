#!/usr/bin/env python3
"""h035: how long a named place stays right. Zero tokens; nothing of the repository is run.

  python3 bench/places_stale.py            every step, resumable
  python3 bench/places_stale.py --sheet    the 30 hand-check cases, without the rule's answer

Rules: bench/hypotheses/h035-places-go-stale.md. Data: ~/.cache/vibegraph-bench/h035/<repo>/.
"""
import difflib
import json
import random
import re
import subprocess
import sys
import tarfile
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from history_backtest import REPOS, git  # noqa: E402
from vgbench.config import home  # noqa: E402

VG = Path(__file__).resolve().parent.parent
OUT = home() / "h035"
SEED, DRAW, CHECKED = 35, 200, (1, 3, 6, 12)
SKIP = re.compile(r"(^|/)(tests?|__tests__|__mocks__|e2e|migrations?|alembic|generated|__generated__|locales?|node_modules|dist|build|vendor)/"
                  r"|(^|/)(test_[^/]*|conftest)\.py$|\.(test|spec|stories|d|generated|gen)\.[a-z]+$")

DRIVER = r"""
import fs from "node:fs";
const [vg, work, mode, input, out] = process.argv.slice(1);
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const loaded = loadEnvelope(work, null, pipelineHere(work), { cache: true });
const env = loaded.envelope;
if (mode === "freeze") {
  const defs = {};
  for (const [f, ir] of Object.entries(env.files)) defs[f] = ir.nodes.filter((n) => n.name && /^(function_def|class_def|assignment)$/.test(n.type))
    .map(({ id, type, name, line, endLine, decoratorLine, parentId }) => ({ id, type, name, line, endLine, decoratorLine, parentId }));
  fs.writeFileSync(out, JSON.stringify({ defs, failed: Object.keys(loaded.parseErrors ?? {}) }));
} else { // "check": one callers-only rule a place; at the start the callers are read and written into it
  const { checkStatedRules } = await import(vg + "/src/server/constraint_report.ts");
  const { buildQualityFacts } = await import(vg + "/src/server/quality/facts.ts");
  const { buildStackIndex } = await import(vg + "/src/server/stack.ts");
  const stack = buildStackIndex(env, work);
  const places = JSON.parse(fs.readFileSync(input, "utf8"));
  if (!places.rules) {
    const facts = buildQualityFacts({ envelope: env, root: work, commit: "x", stack, runDelta: null, parseErrors: loaded.parseErrors });
    const callers = new Map();
    for (const r of facts.references) { if (!callers.has(r.toName)) callers.set(r.toName, new Set()); callers.get(r.toName).add(r.fromFile); }
    places.rules = places.drawn.map((p, i) => ({ id: `c${i + 1}`, kind: "invariant", text: `Only these files call \`${p.key}\`.`, scope: { all: true }, source: "human", createdAt: "",
      ...(p.type === "assignment" ? {} : { check: { rule: "callers-only", target: p.key.split(".").pop(), files: [...new Set([p.file, ...(callers.get(p.key.split(".").pop()) ?? [])])] } }) }));
    fs.writeFileSync(input, JSON.stringify(places));
  }
  const r = checkStatedRules({ envelope: env, root: work, stack, parseErrors: loaded.parseErrors ?? null, constraints: places.rules });
  fs.writeFileSync(out, JSON.stringify({ unchecked: r.unchecked.length, rows: r.results.map((x) => ({ id: x.id, verdict: x.verdict, reason: x.reason })) }));
}
"""
PLACES = r"""
import fs from "node:fs";
const [vg, input, out] = process.argv.slice(1);
const { rulePlaces } = await import(vg + "/src/server/rule_anchors.ts");
const jobs = JSON.parse(fs.readFileSync(input, "utf8"));
const seen = new Map(), files = (p) => { if (!seen.has(p)) seen.set(p, Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(p, "utf8")).defs).map(([f, nodes]) => [f, { nodes }]))); return seen.get(p); };
fs.writeFileSync(out, JSON.stringify(jobs.map(({ keys, frozen }) => {
  const rules = keys.map((k, i) => ({ id: String(i), kind: "invariant", text: `\`${k}\``, scope: { all: true }, source: "human", createdAt: "" }));
  const at = rulePlaces(rules, files(frozen), { max: Infinity });
  return keys.map((_, i) => (at.get(String(i)) ?? []).map((p) => `${p.file}:${p.line}`));
})));
"""


def node(script, *args):
    subprocess.run(["systemd-run", "--user", "--scope", "-q", "-p", "MemoryMax=9G", "-p", "MemorySwapMax=0", "node", "--experimental-strip-types",
                    "--no-warnings", "--input-type=module", "-e", script, str(VG), *map(str, args)], check=True, cwd=VG)


class Repo:
    def __init__(self, name):
        self.name, r = name, REPOS[name]
        self.mirror, self.dir = str(home() / "mirrors" / r["mirror"]), OUT / name
        self.dir.mkdir(parents=True, exist_ok=True)
        pin = r["pin"]
        when = lambda c: datetime.fromisoformat(git("-C", self.mirror, "log", "-1", "--format=%cI", c).strip())
        before = lambda t: git("-C", self.mirror, "rev-list", "--first-parent", "-1", f"--before={t.isoformat()}", pin).strip()
        c0 = before(when(pin) - timedelta(days=365))
        self.months = [c0] + [before(when(c0) + timedelta(days=k * 30.4375)) for k in range(1, 12)] + [git("-C", self.mirror, "rev-parse", pin).strip()]
        self._defs, self._text, self._like = {}, {}, {}

    def checkout(self, k):
        work = self.dir / "work"
        if not work.exists():
            git("clone", "-q", "--shared", self.mirror, str(work))
        git("checkout", "-q", "-f", self.months[k], cwd=work)
        git("clean", "-q", "-fdx", cwd=work)
        return work

    def freeze(self):
        for k in range(13):
            out = self.dir / f"m{k}.json"
            if not out.exists():
                node(DRIVER, self.checkout(k), "freeze", "-", out)
            d = json.loads(out.read_text())
            print(f"{self.name} month {k} {self.months[k][:10]} {len(d['defs'])} files read, {len(d['failed'])} failed", flush=True)

    def defs(self, k):
        """(file, key) -> the definition; key is `name`, or `Class.name` for a method. A name defined twice in a file is kept once, marked."""
        if k not in self._defs:
            out = {}
            for f, nodes in json.loads((self.dir / f"m{k}.json").read_text())["defs"].items():
                by = {n["id"]: n for n in nodes}
                for n in nodes:
                    p = by.get(n["parentId"]) if n["parentId"] else None
                    if n["parentId"] and not (p and p["type"] == "class_def" and not p["parentId"] and n["type"] == "function_def"):
                        continue
                    top = p or n  # the parser gives no parent to a local inside a callback or an object's member: only column 0 is module level
                    if not re.match(r"\S", (self.show(k, f) or [""] * top["line"])[top["line"] - 1]):
                        continue
                    key = f"{p['name']}.{n['name']}" if p else n["name"]
                    if (f, key) in out:
                        out[(f, key)]["twice"] = True
                    else:
                        out[(f, key)] = {**n, "file": f, "key": key}
            self._defs[k] = out
            names = {}
            for (f, key) in out:
                names.setdefault(key, []).append(f)
            self._defs[k, "names"] = names
        return self._defs[k]

    def show(self, k, f):
        if ("all", k) not in self._text:  # one read a month, not one a file
            self._text["all", k] = True
            with subprocess.Popen(["git", "-C", self.mirror, "archive", self.months[k]], stdout=subprocess.PIPE) as a, tarfile.open(fileobj=a.stdout, mode="r|") as t:
                for m in t:
                    if m.isfile() and re.search(r"\.(py|tsx?|mjs|cjs|js|md|mdx|mdc|sh|sql|cursorrules)$", m.name):
                        self._text[k, m.name] = t.extractfile(m).read().decode("utf-8", "replace").split("\n")
        if (k, f) not in self._text:  # existence from the tree: `git show` of a missing path with [brackets] succeeds, empty
            if ("tree", k) not in self._text:
                self._text["tree", k] = set(git("-C", self.mirror, "-c", "core.quotepath=off", "ls-tree", "-r", "--name-only", self.months[k]).splitlines())
            r = subprocess.run(["git", "-C", self.mirror, "show", f"{self.months[k]}:{f}"], capture_output=True, text=True, errors="replace") if f in self._text["tree", k] else None
            self._text[k, f] = r.stdout.split("\n") if r and r.returncode == 0 else None
        return self._text[k, f]

    def body(self, k, d):
        return "\n".join((self.show(k, d["file"]) or [])[(d.get("decoratorLine") or d["line"]) - 1:d["endLine"]])

    def tokens(self, k, d):
        at = ("t", k, d["file"], d["key"])
        if at not in self._like:
            self._like[at] = [t for t in re.findall(r"\w+|[^\w\s]", self.body(k, d)) if t != d["name"]]
        return self._like[at]

    def like(self, a, b):  # a, b: (month, definition)
        x, y = self.tokens(*a), self.tokens(*b)
        if 2 * min(len(x), len(y)) < 0.5 * (len(x) + len(y)):
            return 0.0  # the ratio cannot reach 0.5
        m = difflib.SequenceMatcher(None, x, y, autojunk=False)
        return m.ratio() if m.real_quick_ratio() >= 0.5 and m.quick_ratio() >= 0.5 else 0.0

    def gone_to(self, s, t, p):
        """A new definition 0.7 or more like the start's, the likest first."""
        start = self.defs(s)
        best = max(((self.like((s, p), (t, d)), k) for k, d in self.defs(t).items() if k not in start and k != (p["file"], p["key"])), default=(0, None))
        return best if best[0] >= 0.7 else None

    def state(self, s, t, p):
        now, f, key = self.defs(t), p["file"], p["key"]
        there = self.show(t, f) is not None
        note = ""
        if (f, key) in now:
            d, sym = now[f, key], "same"
            if self.like((s, p), (t, d)) < 0.5:
                note = "rewritten in place"
                if len(self.tokens(s, p)) >= 12 and (g := self.gone_to(s, t, p)):
                    sym, note = "wrong", f"the code is now {g[1][1]} in {g[1][0]}"
            line = "same" if sym == "same" and d["line"] <= p["line"] <= d["endLine"] else "wrong"
            return {"symbol": sym, "file": sym, "line": line, "note": note, "exact": d["line"] == p["line"]}
        other = [g for g in self._defs[t, "names"].get(key, []) if g != f]
        if len(other) == 1:
            if (other[0], key) in self.defs(s) and self.like((s, p), (t, now[other[0], key])) < 0.5:
                sym, note = "wrong", f"a namesake in {other[0]}"
            else:
                sym, note = "moved", other[0]
        elif other:
            sym, note = "wrong", f"{len(other)} files define it"
        else:
            sym = "gone"
            if len(self.tokens(s, p)) >= 12 and (g := self.gone_to(s, t, p)):
                note = f"renamed: {g[1][1]} in {g[1][0]}"
        file = "gone" if not there or sym == "gone" else "wrong"
        return {"symbol": sym, "file": file, "line": file, "note": note, "exact": False, "fileThere": there,
                "gitFinds": not there and f in self.renames(s, t)}

    def renames(self, s, t):
        if ("r", s, t) not in self._like:
            rows = git("-C", self.mirror, "-c", "core.quotepath=off", "diff", "-M", "-l0", "--name-status", "--diff-filter=R", self.months[s], self.months[t]).splitlines()
            self._like["r", s, t] = {r.split("\t")[1] for r in rows}
        return self._like["r", s, t]

    def pool(self, k):
        return [d for (f, key), d in sorted(self.defs(k).items()) if not SKIP.search(f) and not d.get("twice") and re.fullmatch(r"[A-Za-z_]\w*(\.[A-Za-z_]\w*)?", key)]

    def draw(self, k):
        pool = self.pool(k)
        return random.Random(SEED).sample(pool, min(DRAW, len(pool)))

    def documented(self):
        words = set()
        for f in git("-C", self.mirror, "ls-tree", "-r", "--name-only", self.months[0]).splitlines():
            if re.search(r"\.(md|mdx|mdc)$|\.cursorrules$", f):
                words |= {w.removesuffix("()") for line in self.show(0, f) for w in re.findall(r"`([^`\s]+)`", line)}
        self.defs(0)
        names = self._defs[0, "names"]
        return [self.defs(0)[names[w][0], w] for w in sorted(words) if len(names.get(w, [])) == 1 and not self.defs(0)[names[w][0], w].get("twice")]

    def checks(self):
        src = self.dir / "places.json"
        if not src.exists():
            src.write_text(json.dumps({"drawn": self.draw(0)}))
        for k in (0, *CHECKED):
            out = self.dir / f"check{k}.json"
            if not out.exists():
                node(DRIVER, self.checkout(k), "check", src, out)

    def check_warns(self, t):
        """The places whose rule `check` can no longer find a target for, and could at the start."""
        lost = lambda k: {int(r["id"][1:]) - 1 for r in json.loads((self.dir / f"check{k}.json").read_text())["rows"]
                          if r["verdict"] == "unverifiable" and "knows no definition" in r["reason"]}
        return lost(t) - lost(0), lost(0)

    def sync_warns(self, s, pairs):
        jobs = [{"keys": [p["key"] for p in ps], "frozen": str(self.dir / f"m{k}.json")} for ps, t in pairs for k in (s, t)]
        (self.dir / "jobs.json").write_text(json.dumps(jobs))
        node(PLACES, self.dir / "jobs.json", self.dir / "jobs.out.json")
        r = json.loads((self.dir / "jobs.out.json").read_text())
        return [[a != b for a, b in zip(r[2 * i], r[2 * i + 1])] for i in range(len(pairs))]


def rows(repo, group, s, places, months, checked):
    out = []
    for t, warns in zip(months, repo.sync_warns(s, [(places, t) for t in months])):
        lost, never = repo.check_warns(t) if checked else (set(), set())
        for i, (p, w) in enumerate(zip(places, warns)):
            out.append({"repo": repo.name, "group": group, "start": s, "month": t, "after": t - s, "i": i, "key": p["key"], "path": p["file"],
                        "type": p["type"], **repo.state(s, t, p), "sync": w, "check": i in lost, "checkNever": i in never})
    return out


def table(title, rs):
    print(f"\n{title}")
    for after in sorted({r["after"] for r in rs}):
        q = [r for r in rs if r["after"] == after]
        n = len(q)
        c = {form: Counter(r[form] for r in q) for form in ("file", "symbol", "line")}
        bad = [r for r in q if r["symbol"] in ("gone", "wrong")]
        silent = [r for r in bad if not r["sync"] and not r["check"]]
        no_check = [r for r in bad if not r["check"]]
        print(f"  +{after:2} mo, {n} places | " + " | ".join(f"{form}: " + " ".join(f"{s} {c[form][s]}" for s in ("same", "moved", "gone", "wrong")) for form in c)
              + f" | symbol gone or wrong {len(bad)}, no warning {len(silent)} ({len(silent) / n:.1%})"
              + (f", with check alone {len(no_check)} ({len(no_check) / n:.1%})" if q[0]["group"] == "drawn" else "")
              + f" | sync warns {sum(r['sync'] for r in q)}, of them still right {sum(r['sync'] and r['symbol'] == 'same' for r in q)}"
              + f" | rewritten {sum(r['note'] == 'rewritten in place' for r in q)}, renamed {sum(r['note'].startswith('renamed') for r in q)}, exact line {sum(r['exact'] for r in q)}"
              + f", file missing {sum(r.get('fileThere') is False for r in q)} (git finds {sum(bool(r.get('gitFinds')) for r in q)})"
              + f" | bad places sit in {len({(r['repo'], r['path']) for r in bad})} files")


def main():
    out = OUT / "rows.json"
    if "--sheet" in sys.argv:
        return sheet(json.loads(out.read_text()))
    all_rows = []
    for name in sorted(REPOS):
        r = Repo(name)
        r.freeze()
        r.checks()
        drawn, doc = json.loads((r.dir / "places.json").read_text())["drawn"], r.documented()
        print(f"{name}: pool {len(r.pool(0))} at C0, {len(doc)} names from its documents; types drawn {dict(Counter(p['type'] for p in drawn))}", flush=True)
        all_rows += rows(r, "drawn", 0, drawn, list(CHECKED), True) + rows(r, "documents", 0, doc, list(CHECKED), False)
        for s in (3, 6, 9):
            all_rows += rows(r, "later", s, r.draw(s), [s + 3], False)
    out.write_text(json.dumps(all_rows))
    for name in (*sorted(REPOS), None):
        table(f"DRAWN {name or 'both'}", [x for x in all_rows if x["group"] == "drawn" and name in (None, x["repo"])])
    table("DOCUMENTS both (check not run)", [x for x in all_rows if x["group"] == "documents"])
    for s in (3, 6, 9):
        table(f"LATER start month {s} (check not run)", [x for x in all_rows if x["group"] == "later" and x["start"] == s])


def sheet(all_rows):
    """The hand check: each case's code at the start and what the later tree holds under that name, no answer shown."""
    q = [r for r in all_rows if r["group"] == "drawn" and r["month"] in (3, 12)]
    rnd, picked = random.Random(SEED), []
    for want, n in (("wrong", 8), ("gone", 7), ("moved", 7)):
        c = [r for r in q if r["symbol"] == want]
        picked += rnd.sample(c, min(n, len(c)))
    same = [r for r in q if r["symbol"] == "same"]
    first = [r for r in same if r["note"]]
    first = rnd.sample(first, min(len(first), (30 - len(picked)) // 2))
    picked += first
    picked += rnd.sample([r for r in same if not r["note"]], 30 - len(picked))
    rnd.shuffle(picked)
    (OUT / "sheet_answers.json").write_text(json.dumps(picked, indent=1))
    repos = {n: Repo(n) for n in REPOS}
    cut = lambda s: "\n".join(x[:150] for x in s.split("\n")[:22])
    for i, r in enumerate(picked, 1):
        g, t = repos[r["repo"]], r["month"]
        now = g.defs(t)
        print(f"\n######## {i}. {r['repo']} month {t}: `{r['key']}` in {r['path']}\n--- at the start\n{cut(g.body(0, g.defs(0)[r['path'], r['key']]))}")
        print(f"--- month {t}: the file {'is there' if g.show(t, r['path']) is not None else 'IS NOT THERE'}")
        for f in g._defs[t, "names"].get(r["key"], [])[:4]:
            print(f"--- `{r['key']}` in {f} (there at the start: {(f, r['key']) in g.defs(0)})\n{cut(g.body(t, now[f, r['key']]))}")
        hits = git_grep(g, t, r["key"].split(".")[-1])
        print(f"--- the name anywhere in that tree: {len(hits)} lines\n" + "\n".join(h[:170] for h in hits[:6]))


def git_grep(g, t, word):
    r = subprocess.run(["git", "-C", g.mirror, "grep", "-nw", "-F", word, g.months[t], "--", "*.py", "*.ts", "*.tsx", "*.vue", "*.js"], capture_output=True, text=True, errors="replace")
    return [x.split(":", 1)[1] for x in r.stdout.splitlines()]


if __name__ == "__main__":
    main()
