"""The judged precision samples (pre-registered): per repository, 40 random
candidates that clear at the chosen setting (comment +0, commit +5) and 40 at
the current one (no bonus), seed fixed. Written to one file per repository,
the setting NOT shown to the judge (labels kept apart)."""
import glob
import json
import random
from pathlib import Path

C = Path.home() / ".cache/vibegraph-bench/calibration"
OUT = Path("out")
SETTINGS = {"chosen": {"comment": 0, "commit": 5}, "current": {}}
for repo in ["openai__openai-agents-python", "pydantic__pydantic-ai", "PrefectHQ__fastmcp"]:
    d = json.loads(Path(glob.glob(str(C / repo / "dump-*.json"))[0]).read_text())
    rng = random.Random(f"h014-judge-{repo}")
    items, labels = [], {}
    for name, bonus in SETTINGS.items():
        clears = [c for c in d["candidates"] if c["score"] + bonus.get(c["where"], 0) >= 5]
        for c in rng.sample(clears, min(40, len(clears))):
            key = f"{c['file']}:{c['line']}"
            if key not in labels:
                items.append({"n": len(items) + 1, "at": key, "where": c["where"], "quote": c["quote"]})
            labels.setdefault(key, []).append(name)
    rng.shuffle(items)
    for i, it in enumerate(items):
        it["n"] = i + 1
    (OUT / f"judge_{repo}.json").write_text(json.dumps(items, indent=1))
    (OUT / f"labels_{repo}.json").write_text(json.dumps(labels, indent=1))
    print(repo, len(items), "items to judge")
