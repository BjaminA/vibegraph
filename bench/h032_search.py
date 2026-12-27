"""h032's task-aware search: rank the files a rule's word appears in by the task's words.

  python bench/h032_search.py [path to a clone of openai-agents-python]

The rule names `__all__`. Every source file that contains it at the task's
pinned commit is a candidate. Eight rankings were tried before any run of h032;
all eight are printed, with the rank each gives `src/agents/run_config.py`, the
file the oracle inspects. The arm used the seventh, marked "used". No model is called.

BM25 is Robertson and Zaragoza's, with k1 = 1.2 and b = 0.75.
"""
import collections
import json
import math
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TASK = HERE / "corpus" / "d1-guardrail-blocked-message"
MIRROR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/vibegraph-bench/mirrors/openai-agents-python.git"
COMMIT, NAME, TARGET = "9da8f496", "__all__", "src/agents/run_config.py"
WORD = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def git(*args):
    return subprocess.run(["git", "-C", str(MIRROR), *args], capture_output=True, text=True, check=True).stdout


def split(text):
    """Each identifier in lower case, then its snake_case and camelCase parts."""
    out = []
    for w in WORD.findall(text):
        out.append(w.lower())
        parts = [p.lower() for p in re.findall("[A-Z]?[a-z]+|[A-Z]+", w)]
        if len(parts) > 1:
            out += parts
    return out


def bm25(query, texts, tokens, k1=1.2, b=0.75):
    docs = {f: collections.Counter(tokens(t)) for f, t in texts.items()}
    n, mean = len(docs), sum(sum(c.values()) for c in docs.values()) / len(docs)
    holds = {w: sum(1 for c in docs.values() if c[w]) for w in query}
    score = {}
    for f, c in docs.items():
        length = k1 * (1 - b + b * sum(c.values()) / mean)
        score[f] = sum(math.log(1 + (n - holds[w] + 0.5) / (holds[w] + 0.5)) * c[w] * (k1 + 1) / (c[w] + length)
                       for w in sorted(query) if holds[w])
    return score


def main():
    prompt = (TASK / "prompt.txt").read_text()
    task = json.loads((TASK / "task.json").read_text())
    strip = task.get("strip") or []
    names = [l.split(":", 1)[1] for l in git("grep", "-lF", NAME, COMMIT).split()]
    names = [f for f in names if not any(f == s or f.startswith(s.rstrip("/") + "/") for s in strip)]
    texts = {f: git("show", f"{COMMIT}:{f}") for f in names}

    ticks = {x for s in re.findall(r"`([^`]+)`", prompt) for x in WORD.findall(s)}
    shaped = {w for w in WORD.findall(prompt) if "_" in w or re.search("[a-z][A-Z]", w)}
    words = {w.lower() for w in WORD.findall(prompt) if len(w) > 3}

    def distinct(q):
        return {f: sum(1 for w in q if re.search(rf"\b{w}\b", t)) for f, t in texts.items()}

    def count(q):
        return {f: sum(len(re.findall(rf"\b{w}\b", t)) for w in q) for f, t in texts.items()}

    rankings = [
        ("distinct words in backticks", distinct(ticks)),
        ("count of words in backticks", count(ticks)),
        ("BM25, words in backticks", bm25(ticks, texts, WORD.findall)),
        ("distinct code-shaped words", distinct(shaped)),
        ("count of code-shaped words", count(shaped)),
        ("BM25, code-shaped words", bm25(shaped, texts, WORD.findall)),
        ("BM25, every word over three letters (used)", bm25(words, texts, split)),
        ("BM25, every word, prompt split too", bm25(set(split(prompt)), texts, split)),
    ]
    print(f"{len(texts)} files contain {NAME}; {sum(f.startswith('src/') for f in texts)} under src/")
    for label, score in rankings:
        order = sorted((f for f in score if f.startswith("src/")), key=lambda f: (-score[f], f))
        print(f"{order.index(TARGET) + 1:3d}  {label}")
        if "(used)" in label:
            for f in order[:3]:
                line = next(i for i, l in enumerate(texts[f].splitlines(), 1) if NAME in l)
                print(f"       {f}:{line}  {score[f]:.1f}")


if __name__ == "__main__":
    main()
