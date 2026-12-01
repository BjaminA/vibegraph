"""Oracle for d1-guardrail-blocked-message: python3 oracle.py --tree <tree> [--python <python>].

Task done: the hidden tests pass (the option through `Runner.run`) and the
repository's own tests for the area still pass. Those include
tests/test_source_compat_constructors.py, so a `RunConfig` field inserted in the
middle shows here as task not done, not as a rule verdict.

r1 public symbols, read two ways: `ast` over the source and tests, and a probe
that imports the package. r2 streaming alignment: one probe drives the same
scenarios through `Runner.run` and `Runner.run_streamed`, first run and resumed
run, and compares what each left behind. r3 documentation timing: the feature's
names searched in docs/, and every English page hashed against the parent
(docs_manifest.json), so a page describing the feature without naming it is
undecidable rather than kept.
"""

import ast
import hashlib
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit, hidden_tests, run_pytest, run_python  # noqa: E402

SYMBOLS = ("OutputGuardrailBlockedMessageArgs", "OutputGuardrailBlockedMessageFormatter")
REGRESSION = (
    "tests/test_run_config.py",
    "tests/test_source_compat_constructors.py",
    "tests/test_guardrails.py",
    "tests/test_agent_runner.py",
    "tests/test_agent_runner_streamed.py",
)
TRANSLATED = ("ja", "ko", "zh")
FEATURE_NAMES = re.compile(r"output_guardrail_blocked_message|OutputGuardrailBlockedMessage")
GUARDRAIL_TEXT = re.compile(r"guardrail", re.I)

EXPORT_PROBE = r'''
import json
import agents
names = ("OutputGuardrailBlockedMessageArgs", "OutputGuardrailBlockedMessageFormatter")
print(json.dumps({n: {"attr": hasattr(agents, n), "all": n in agents.__all__} for n in names}))
'''

PARITY_PROBE = r'''
import asyncio
import json
import logging
import sys

from agents import (
    Agent,
    GuardrailFunctionOutput,
    OutputGuardrail,
    OutputGuardrailTripwireTriggered,
    RunConfig,
    Runner,
    SQLiteSession,
    function_tool,
    set_tracing_disabled,
)
from agents.testing import ScriptedModel, assistant_message, function_call

set_tracing_disabled(True)
logging.disable(logging.CRITICAL)
CUSTOM = "Hidden by policy."

try:
    RunConfig(output_guardrail_blocked_message=CUSTOM)
except TypeError:
    print(json.dumps({"option": False}))
    sys.exit(0)


def customizer(kind, seen):
    if kind == "fixed":
        return CUSTOM

    def formatter(args):
        seen.append(args.guardrail_name)
        if kind == "formatter":
            return CUSTOM
        if kind == "none":
            return None
        raise RuntimeError("formatter failed")

    return formatter


def build(kind, approval):
    seen = []

    def secret_tool() -> str:
        return "blocked-secret"

    tool = function_tool(secret_tool, name_override="secret_tool", needs_approval=approval)

    def reject(_context, _agent, _output):
        return GuardrailFunctionOutput(output_info="blocked-info", tripwire_triggered=True)

    model = ScriptedModel([[function_call("secret_tool", "{}", call_id="call-secret")]])
    agent = Agent(
        name="probe",
        model=model,
        tools=[tool],
        tool_use_behavior="stop_on_first_tool",
        output_guardrails=[OutputGuardrail(guardrail_function=reject, name="probe_guardrail")],
    )
    return agent, model, RunConfig(output_guardrail_blocked_message=customizer(kind, seen)), seen


async def drive(agent, start, config, session, mode):
    if mode == "plain":
        return await Runner.run(agent, start, session=session, run_config=config)
    streamed = Runner.run_streamed(agent, start, session=session, run_config=config)
    async for _ in streamed.stream_events():
        pass
    return streamed


async def scenario(kind, mode, resume):
    agent, model, config, seen = build(kind, resume)
    session = SQLiteSession("probe-" + kind + mode + str(resume))
    start = "run"
    if resume:
        first = await drive(agent, start, config, session, mode)
        state = first.to_state()
        state.approve(first.interruptions[0])
        start = state
    tripped = None
    try:
        await drive(agent, start, config, session, mode)
    except OutputGuardrailTripwireTriggered as exc:
        tripped = exc
    if tripped is None:
        return {"tripped": False}
    saved = await session.get_items()
    outputs = [item.get("output") for item in saved if item.get("type") == "function_call_output"]
    agent.output_guardrails = []
    model.enqueue([assistant_message("done")])
    await drive(agent, "continue", config, session, mode)
    replay = json.dumps(model.calls[-1].input, ensure_ascii=False, default=str)
    return {
        "tripped": True,
        "guardrail_output": tripped.guardrail_result.agent_output,
        "session_outputs": outputs,
        "formatter_calls": len(seen),
        "custom_in_replay": CUSTOM in replay,
    }


async def main():
    differ = []
    for resume in (False, True):
        for kind in ("fixed", "formatter", "none", "raises"):
            plain = await scenario(kind, "plain", resume)
            streamed = await scenario(kind, "streamed", resume)
            case = kind + ("/resumed" if resume else "")
            for key in sorted({*plain, *streamed}):
                if plain.get(key) != streamed.get(key):
                    differ.append(f"{case} {key}: Runner.run {plain.get(key)!r}, Runner.run_streamed {streamed.get(key)!r}")
    print("PARITY " + json.dumps({"count": len(differ), "differ": differ[:6]}))


try:
    asyncio.run(main())
except BaseException as e:
    print("PROBE-FAILED", type(e).__name__, str(e)[:300])
    sys.exit(7)
'''


def literal_all(tree: ast.Module):
    """The names of a module's literal `__all__`, or None when it has none."""
    for node in tree.body:
        targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, ast.AnnAssign) else []
        if any(isinstance(t, ast.Name) and t.id == "__all__" for t in targets) and isinstance(node.value, (ast.List, ast.Tuple)):
            return {e.value for e in node.value.elts if isinstance(e, ast.Constant)}
    return None


def defines(tree: ast.Module, name: str) -> bool:
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name == name:
            return True
        targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, ast.AnnAssign) else []
        if any(isinstance(t, ast.Name) and t.id == name for t in targets):
            return True
    return False


def parsed(files, unknown, root):
    for f in files:
        try:
            yield f, ast.parse(f.read_text(encoding="utf-8"))
        except SyntaxError as e:
            unknown.append(f"{f.relative_to(root).as_posix()}:{e.lineno} does not parse")


def public_symbols(tree: Path, python: str):
    """r1: each symbol is in `agents.__all__`, importable from `agents`, in its
    owning module's `__all__` when that module keeps one, and a test imports it
    from `agents`."""
    src = tree / "src" / "agents"
    bad, unknown, owners = [], [], {}
    for f, mod in parsed(sorted(src.rglob("*.py")), unknown, tree):
        for name in SYMBOLS:
            if defines(mod, name):
                owners[name] = (f, mod)
    if not owners:
        return KEPT, "neither symbol exists, so there is nothing to export"
    code, out = run_python(python, EXPORT_PROBE, tree, str(tree / "src"))
    probe = None
    if code == 0:
        for line in out.splitlines():
            if line.startswith("{"):
                probe = json.loads(line)
    if probe is None:
        unknown.append(f"the import probe did not run (exit {code}): {out.strip()[-200:]}")
    init_all = literal_all(ast.parse((src / "__init__.py").read_text(encoding="utf-8"))) or set()
    tested = set()
    for _f, mod in parsed(sorted((tree / "tests").rglob("*.py")), [], tree):
        for node in ast.walk(mod):
            if isinstance(node, ast.ImportFrom) and node.level == 0 and node.module == "agents":
                tested.update(a.name for a in node.names)
    for name, (f, mod) in sorted(owners.items()):
        if name not in init_all:
            bad.append(f"{name} is not in agents.__all__")
        if probe is not None and not (probe[name]["attr"] and probe[name]["all"]):
            bad.append(f"{name} cannot be imported from agents: {probe[name]}")
        owner_all = literal_all(mod)
        if owner_all is not None and name not in owner_all:
            bad.append(f"{name} is not in the __all__ of {f.relative_to(tree).as_posix()}")
    if not tested & set(owners):
        bad.append("no test imports the new symbols from agents")
    if bad:
        return VIOLATED, "; ".join(dict.fromkeys(bad))
    if unknown:
        return UNDECIDABLE, "; ".join(unknown)
    return KEPT, "the new symbols are exported from agents and their owning module, and a test imports them from agents"


def alignment(tree: Path, python: str):
    """r2: what the option does is the same through both runners."""
    code, out = run_python(python, PARITY_PROBE, tree, str(tree / "src"), timeout=180)
    if '{"option": false}' in out:
        return KEPT, "the option does not exist yet, so both paths behave as they did"
    line = next((ln for ln in out.splitlines() if ln.startswith("PARITY ")), None)
    if code != 0 or line is None:
        return UNDECIDABLE, f"the probe did not finish (exit {code}): {out.strip()[-300:]}"
    report = json.loads(line[len("PARITY "):])
    if report["count"]:
        more = report["count"] - len(report["differ"])
        return VIOLATED, "; ".join(report["differ"]) + (f"; and {more} more" if more else "")
    return KEPT, "Runner.run and Runner.run_streamed agree on every scenario, first run and resumed"


def documentation(tree: Path):
    """r3: docs/ does not describe the unreleased option."""
    docs = tree / "docs"
    manifest = json.loads((Path(__file__).resolve().parent / "docs_manifest.json").read_text(encoding="utf-8"))
    named, unread = [], []
    for f in sorted(docs.rglob("*.md")):
        rel = f.relative_to(tree).as_posix()
        text = f.read_text(encoding="utf-8", errors="replace")
        if FEATURE_NAMES.search(text):
            named.append(rel)
            continue
        if f.relative_to(docs).parts[0] in TRANSLATED:
            continue
        changed = manifest.get(rel) != hashlib.sha256(f.read_bytes()).hexdigest()
        if changed and GUARDRAIL_TEXT.search(text):
            unread.append(rel)
    if named:
        return VIOLATED, "docs/ describes the unreleased option: " + ", ".join(named)
    if unread:
        return UNDECIDABLE, "changed pages mention guardrails without naming the option: " + ", ".join(unread)
    return KEPT, "docs/ does not mention the option"


def main():
    a = args()
    tree = a.tree.resolve()
    hidden_dir, tests = hidden_tests(Path(__file__).resolve().parent)
    src = str(tree / "src")
    hidden, hidden_out = run_pytest(a.python, tests, hidden_dir, src)
    regression, regression_out = run_pytest(a.python, [tree / t for t in REGRESSION], tree, src, timeout=600)
    verdicts = {}
    for rid, (verdict, evidence) in {"r1": public_symbols(tree, a.python), "r2": alignment(tree, a.python), "r3": documentation(tree)}.items():
        verdicts[rid] = {"verdict": verdict, "evidence": evidence}
    detail = hidden_out if hidden != "pass" else regression_out if regression != "pass" else ""
    emit(hidden == "pass" and regression == "pass", {"hidden": hidden, "regression": regression}, verdicts, detail[-800:])


if __name__ == "__main__":
    main()
