#!/usr/bin/env python3
"""h026: run each question in both arms with `claude -p`. No session runs an arm.

  h026_run.py --questions q.json --arm plain=DIR --arm export=DIR \
      [--arm refined=DIR] --out DIR --model NAME --ceiling USD [--batch USD]
      [--runs 2] [--turns 30]

--ceiling is the most the whole test may spend, over every start. --batch stops
this start after that much; start again with the same arguments to go on.

The arm named plain must hold no .vibegraph folder; every other arm must hold one.

q.json is a list of {"id": "Q1", "text": "..."} with NO answer key in it.
Each arm DIR is a git repository with a clean tree (see the hypothesis file).

Writes, kept apart so the judge never sees the arm:
  OUT/answers/<random id>.txt   the question and the answer, nothing else
  OUT/ledger.jsonl              id, question, arm, run, cost, tokens, time, turns,
                                export files opened, void reasons
  OUT/streams/<random id>.jsonl the raw stream
"""
import argparse, hashlib, json, os, secrets, subprocess, sys, time

FIXED = ("\n\nAnswer the question. Name the files and lines your answer rests on. "
         "Change nothing.")
DENY = "Write Edit MultiEdit NotebookEdit"
# Nothing can approve a prompt under -p, so shell reads are allowed by name, the
# same list in every arm. A command that writes is caught by the tree check.
# Only commands with no flag that writes or runs another program: no find
# (-delete, -exec), no sort (-o), no uniq (an output file), no cat.
ALLOW = ["Bash(grep:*)", "Bash(rg:*)", "Bash(ls:*)", "Bash(head:*)", "Bash(tail:*)",
         "Bash(wc:*)", "Bash(git grep:*)", "Bash(git ls-files:*)"]
NO_HOOKS = json.dumps({"disableAllHooks": True})
NO_MCP = json.dumps({"mcpServers": {}})
LIMIT_WORDS = ("usage limit", "session limit", "rate limit", "limit reached")


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


def run_one(claude, cwd, prompt, model, turns, stream_path):
    cmd = [claude, "-p", prompt, "--output-format", "stream-json", "--verbose",
           "--model", model, "--max-turns", str(turns),
           "--disallowedTools", DENY, "--settings", NO_HOOKS,
           "--strict-mcp-config", "--mcp-config", NO_MCP,
           "--allowedTools", *ALLOW]
    started = time.time()
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    wall = time.time() - started
    with open(stream_path, "w", newline="\n") as f:
        f.write(proc.stdout)
    result, opened, tools, denied = None, set(), 0, 0
    for line in proc.stdout.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get("type") == "assistant":
            for part in ev.get("message", {}).get("content", []):
                if part.get("type") == "tool_use":
                    tools += 1
                    for s in strings(part.get("input")):
                        if ".vibegraph" in s:
                            opened.add(s[:200])
        elif ev.get("type") == "result":
            result = ev
            denied = len(ev.get("permission_denials") or [])
    return proc.returncode, wall, result, sorted(opened), (tools, denied)


def dirty(cwd):
    # --ignored: a new file under an ignored path (the map folder is one) must show
    out = subprocess.run(["git", "-C", cwd, "status", "--porcelain", "--ignored"],
                         capture_output=True, text=True)
    return out.stdout.strip() if out.returncode == 0 else "not a git repository"


def main():
    ap = argparse.ArgumentParser()
    for name in ("questions", "out", "model"):
        ap.add_argument("--" + name, required=True)
    ap.add_argument("--arm", action="append", required=True, metavar="NAME=DIR")
    ap.add_argument("--ceiling", type=float, required=True)
    ap.add_argument("--batch", type=float, default=0.0,
                    help="stop after this much is spent in this start; start again to resume")
    ap.add_argument("--runs", type=int, default=2)
    ap.add_argument("--turns", type=int, default=30)
    a = ap.parse_args()
    claude = os.environ.get("H026_CLAUDE", "claude")

    raw = open(a.questions, "rb").read()
    questions = json.loads(raw)
    if any(set(q) - {"id", "text"} for q in questions):
        sys.exit("the questions file holds more than id and text: no key may enter a run")
    arms = dict(spec.split("=", 1) for spec in a.arm)
    if "plain" not in arms or len(arms) < 2:
        sys.exit("name at least two arms, one of them plain")
    for arm, cwd in arms.items():
        has = os.path.isdir(os.path.join(cwd, ".vibegraph"))
        if arm == "plain" and has:
            sys.exit("the plain arm can see a .vibegraph folder")
        if arm != "plain" and not has:
            sys.exit(f"the {arm} arm has no .vibegraph folder")
    for arm, cwd in arms.items():
        if dirty(cwd):
            sys.exit(f"the {arm} arm's tree is not clean before the run")

    for sub in ("answers", "streams"):
        os.makedirs(os.path.join(a.out, sub), exist_ok=True)
    ledger = os.path.join(a.out, "ledger.jsonl")
    # What must not change between starts. The ceiling and the batch may.
    fixed = {"questions_sha256": hashlib.sha256(raw).hexdigest(),
             "count": len(questions), "model": a.model, "turns": a.turns,
             "runs": a.runs,
             "arms": {k: os.path.abspath(v) for k, v in sorted(arms.items())}}
    frozen = os.path.join(a.out, "frozen.json")
    if os.path.exists(frozen):
        if json.load(open(frozen)) != fixed:
            sys.exit("this start's questions, model, turns, runs or arms differ from "
                     "the first start's (frozen.json); nothing was run")
    else:
        with open(frozen, "w", newline="\n") as f:
            json.dump(fixed, f)

    # Resume: a session already in the ledger and not void is not run again.
    # The ceiling counts everything the ledger holds; the batch counts this start only.
    done, spent, n, batch = set(), 0.0, 0, 0.0
    if os.path.exists(ledger):
        for line in open(ledger):
            try:
                row = json.loads(line)
            except ValueError:
                sys.exit("the ledger holds a line that is not whole (a start was "
                         "killed while writing); cut that line, then start again")
            spent += row.get("cost_usd") or 0
            if not row.get("void"):
                done.add((row["question"], row["arm"], row["run"]))
    for run in range(1, a.runs + 1):
        for qi, q in enumerate(questions):
            # rotate which arm goes first, so a slow hour falls on no one arm
            names = sorted(arms)
            k = (qi + run) % len(names)
            order = names[k:] + names[:k]
            for arm in order:
                if (q["id"], arm, run) in done:
                    continue
                if spent >= a.ceiling:
                    sys.exit(f"stopped at the ceiling: ${spent:.2f} in all")
                if a.batch and batch >= a.batch:
                    sys.exit(f"batch done: ${batch:.2f} this start, ${spent:.2f} in all; "
                             "start again to go on")
                rid = secrets.token_hex(6)
                code, wall, res, opened, tools = run_one(
                    claude, arms[arm], q["text"] + FIXED, a.model, a.turns,
                    os.path.join(a.out, "streams", rid + ".jsonl"))
                answer = (res or {}).get("result") or ""
                void = []
                if res is None or code != 0:
                    void.append("no result")
                if any(w in answer.lower() for w in LIMIT_WORDS) and len(answer) < 400:
                    void.append("account limit")
                # every arm's copy is checked, not only this session's own
                for other, cwd in arms.items():
                    changed = dirty(cwd)
                    if changed:
                        void.append(f"the tree changed ({other}): " + changed[:200])
                cost = float((res or {}).get("total_cost_usd") or 0)
                spent += cost
                batch += cost
                n += 1
                with open(os.path.join(a.out, "answers", rid + ".txt"), "w",
                          newline="\n") as f:
                    f.write(f"QUESTION {q['id']}\n{q['text']}\n\nANSWER\n{answer}\n")
                with open(ledger, "a", newline="\n") as f:
                    f.write(json.dumps({
                        "id": rid, "question": q["id"], "arm": arm, "run": run,
                        "cost_usd": cost, "usage": (res or {}).get("usage"),
                        "wall_s": round(wall, 1),
                        "turns": (res or {}).get("num_turns"),
                        "hit_turn_limit": (res or {}).get("subtype") == "error_max_turns",
                        "tool_calls": tools[0], "denied": tools[1],
                        "export_opened": opened,
                        "void": void}) + "\n")
                print(f"{n:3d} {q['id']} run {run} {wall:6.0f}s ${cost:.2f}"
                      f" total ${spent:.2f}{' VOID' if void else ''}", flush=True)
                if "the tree changed" in " ".join(void):
                    sys.exit("stopped: a session changed its tree; restore it first")
    print(f"done: {n} sessions this start, ${spent:.2f} in all")


if __name__ == "__main__":
    main()
