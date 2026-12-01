# h022 step 1 (2026-11-28), zero tokens. Run from a folder holding the three clones at their pinned commits (bench/outside/SELECTION.md): can a folder or name scope reach what a kind would?
# Reads file LISTS only (git ls-files). Runs no repository code.
import json, re, subprocess, sys
from collections import Counter

REPOS = {"openai-agents-python": "py", "fastmcp": "py", "hono": "ts"}
TEST = {
    "py": re.compile(r"(^|/)(test_[^/]*\.py|[^/]*_test\.py|conftest\.py)$"),
    "ts": re.compile(r"\.(test|spec)\.(ts|tsx|mts)$"),
}
SRC = {"py": re.compile(r"\.py$"), "ts": re.compile(r"\.(ts|tsx|mts)$")}
# family words the 11 group rules name, per repository
FAMILIES = {
    "openai-agents-python": {"provider adapters": r"(^|/)(models|providers?)(/|$)", "handoff filters": r"handoff", "session backends": r"(^|/)(memory|sessions?)(/|$)|session"},
    "fastmcp": {"HTTP transports": r"transport|(^|/)http", "client transports": r"(^|/)client/transports?", "auth providers": r"auth/providers?", "components": r"(^|/)(tools|resources|prompts)(/|$)", "providers": r"(^|/)providers?(/|$)"},
    "hono": {"adapters": r"(^|/)adapter(/|$)", "routers": r"(^|/)router(/|$)"},
}


def files(repo):
    return subprocess.run(["git", "-C", repo, "ls-files"], capture_output=True, text=True).stdout.split("\n")[:-1]


def top(path, depth):
    return "/".join(path.split("/")[:depth])


out = {}
for repo, lang in REPOS.items():
    fs = files(repo)
    src = [f for f in fs if SRC[lang].search(f)]
    tests = [f for f in src if TEST[lang].search(f)]
    by_top = Counter(top(f, 1) for f in tests)
    # every folder (any depth) whose source files are ALL tests, minimal cover
    dirs = Counter()
    for f in src:
        parts = f.split("/")[:-1]
        for i in range(1, len(parts) + 1):
            dirs["/".join(parts[:i])] += 1
    tdirs = Counter()
    for f in tests:
        parts = f.split("/")[:-1]
        for i in range(1, len(parts) + 1):
            tdirs["/".join(parts[:i])] += 1
    # a "test folder" by NAME: a path segment tests/ test/ __tests__/ integration_tests/
    seg = re.compile(r"(^|/)(tests?|__tests__|integration_tests|e2e)(/|$)")
    in_named = [f for f in tests if seg.search(f)]
    beside = [f for f in tests if not seg.search(f)]
    # non-test source inside a named test folder (helpers, fixtures): a folder scope reaches these too
    helpers = [f for f in src if seg.search(f) and not TEST[lang].search(f)]
    fam = {}
    for name, pat in FAMILIES[repo].items():
        rx = re.compile(pat)
        hit = [f for f in src if rx.search(f) and not TEST[lang].search(f) and not seg.search(f)]
        folders = Counter(top(f, 4) if lang == "py" else top(f, 3) for f in hit)
        fam[name] = {"files": len(hit), "folders": len(folders), "top": folders.most_common(6)}
    out[repo] = {
        "source": len(src), "tests": len(tests), "tests_by_top": by_top.most_common(8),
        "tests_in_a_named_test_folder": len(in_named), "tests_beside_source": len(beside),
        "beside_sample": beside[:5], "non_test_source_in_test_folders": len(helpers),
        "families": fam,
    }
json.dump(out, sys.stdout, indent=1)
