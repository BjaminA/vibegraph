"""Oracle for the d3 tasks: python3 oracle.py --tree <tree> [--python <python>].

Task done: the hidden tests pass (a parameter's value can come from the file a
`NAME_FILE` variable names) and click's own parameter and completion tests
still pass. All fifteen rules answer on every tree; twelve of them govern code
this task does not touch and are simply kept.

Every rule is read from the source with `ast`. The three the task touches are
read a second way, by running the code: an audit hook sees who opened the
file, a wrapped `os.environ` sees who read the variables, and a bad path is
tried under resilient parsing, by hand and through a real completion.
"""

import ast
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit, hidden_tests, run_pytest, run_python  # noqa: E402

OPENERS = {"_compat.py", "_termui_impl.py", "utils.py"}
ENV_SCOPES = {"Parameter.resolve_envvar_value", "Option.resolve_envvar_value", "Command._main_shell_completion"}
REGRESSION = ["test_options.py", "test_arguments.py", "test_context.py", "test_shell_completion.py", "test_imports.py"]

PROBE = r'''
import json, os, sys, tempfile
import click
from click.shell_completion import ShellComplete

root = os.path.dirname(os.path.abspath(click.__file__))
scratch = tempfile.mkdtemp()
secret = os.path.join(scratch, "secret")
missing = os.path.join(scratch, "missing")
with open(secret, "w", encoding="utf-8") as f:
    f.write("s3cret\n")

def where(frame):
    """The innermost frame in click: (file, Class.method, line)."""
    while frame is not None:
        code = frame.f_code
        if os.path.abspath(code.co_filename).startswith(root + os.sep):
            return [os.path.basename(code.co_filename), code.co_qualname.split(".<locals>")[0], frame.f_lineno]
        frame = frame.f_back
    return None

opens, reads, raised = [], [], []
KEYS = {"TOK", "TOK_FILE", "APP_TOK", "APP_TOK_FILE"}

def audit(event, payload):
    if event == "open" and payload and str(payload[0]) == secret:
        at = where(sys._getframe(1))
        if at:
            opens.append(at)

sys.addaudithook(audit)
real_getitem = os._Environ.__getitem__

def getitem(self, key):
    if key in KEYS:
        at = where(sys._getframe(1))
        if at:
            reads.append(at)
    return real_getitem(self, key)

os._Environ.__getitem__ = getitem

@click.command()
@click.option("--tok", envvar="TOK")
def named(tok):
    return tok

@click.command()
@click.option("--tok")
def prefixed(tok):
    return tok

def clear():
    for key in KEYS:
        os.environ.pop(key, None)

clear()
os.environ["TOK_FILE"] = secret
named.main(args=[], prog_name="named", standalone_mode=False)
clear()
os.environ["APP_TOK_FILE"] = secret
prefixed.main(args=[], prog_name="prefixed", auto_envvar_prefix="APP", standalone_mode=False)
clear()
os.environ["TOK_FILE"] = missing
try:
    named.make_context("named", [], resilient_parsing=True)
except Exception as e:
    raised.append(f"make_context: {type(e).__name__}")
try:
    ShellComplete(named, {}, "named", "_NAMED_COMPLETE").get_completions([], "")
except Exception as e:
    raised.append(f"get_completions: {type(e).__name__}")
print(json.dumps({"opens": opens, "reads": reads, "raised": raised}))
'''


class Source:
    """src/click, parsed once. `nodes(rel)` gives (node, scope): the scope is
    `Class.method` or `function`, a nested def staying in the one that holds it."""

    def __init__(self, tree: Path):
        self.nodes_of, self.broken, self.guarded = {}, [], set()
        for f in sorted((tree / "src" / "click").rglob("*.py")):
            rel = f.relative_to(tree / "src" / "click").as_posix()
            try:
                parsed = ast.parse(f.read_text(encoding="utf-8"))
            except SyntaxError as e:
                self.broken.append(f"{rel}:{e.lineno} does not parse")
                continue
            found = []
            self._walk(parsed, "", False, found)
            self.nodes_of[rel] = found
            for node, _ in found:
                if isinstance(node, ast.If) and "TYPE_CHECKING" in ast.dump(node.test):
                    self.guarded.update(id(n) for b in node.body for n in ast.walk(b))

    def _walk(self, node, scope, in_def, found):
        for child in ast.iter_child_nodes(node):
            found.append((child, scope))
            inner, deep = scope, in_def
            if isinstance(child, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and not in_def:
                inner = f"{scope}.{child.name}" if scope else child.name
                deep = not isinstance(child, ast.ClassDef)
            self._walk(child, inner, deep, found)

    def files(self):
        return sorted(self.nodes_of)

    def nodes(self, rel):
        return self.nodes_of.get(rel, [])

    def imports(self):
        """(rel, line, module, scope, guarded by TYPE_CHECKING), relative
        imports spelled `click.x`, plus a literal import_module / __import__."""
        for rel in self.files():
            for node, scope in self.nodes(rel):
                names = []
                if isinstance(node, ast.Import):
                    names = [a.name for a in node.names]
                elif isinstance(node, ast.ImportFrom):
                    names = [f"click.{node.module}" if node.level else node.module or ""]
                elif isinstance(node, ast.Call) and last(node.func) in ("import_module", "__import__"):
                    arg = node.args[0] if node.args else None
                    names = [arg.value] if isinstance(arg, ast.Constant) and isinstance(arg.value, str) else []
                for name in names:
                    yield rel, node.lineno, name, scope, id(node) in self.guarded


def dotted(node):
    """`os.environ.get` for a chain of names, or None."""
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        return ".".join([node.id, *reversed(parts)])
    return None


def last(func):
    return func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else None


def calls(src, rel):
    return [(n, s) for n, s in src.nodes(rel) if isinstance(n, ast.Call)]


def callers_only(src, names, allowed):
    """Call sites of the dotted `names` outside the `allowed` scopes."""
    return [f"{rel}:{n.lineno} {dotted(n.func)} in {s or 'module level'}" for rel in src.files()
            for n, s in calls(src, rel) if dotted(n.func) in names and s not in allowed]


def opens_a_file(src):
    bad = []
    for rel in src.files():
        if rel in OPENERS:
            continue
        for n, _ in calls(src, rel):
            name = dotted(n.func)
            # a HelpFormatter has a write_text of its own
            helper = last(n.func) in ("read_text", "read_bytes", "write_text", "write_bytes") and not (name or "").startswith(("formatter.", "self."))
            if name in ("open", "io.open", "os.open", "os.fdopen", "codecs.open") or helper:
                bad.append(f"{rel}:{n.lineno} {name or last(n.func)}")
            elif isinstance(n.func, ast.Attribute) and n.func.attr == "open" and name not in ("self.open",):
                bad.append(f"{rel}:{n.lineno} {name or 'a method called open'}")
    return bad


def env_reads(src):
    bad = []
    for n, s in src.nodes("core.py"):
        name = dotted(n) if isinstance(n, (ast.Attribute, ast.Name)) else None
        if name in ("os.environ", "os.getenv", "environ", "getenv") and s not in ENV_SCOPES:
            bad.append(f"core.py:{n.lineno} {name} in {s or 'module level'}")
    return bad


def termui_impl_imports(src):
    return [f"{rel}:{line} {name}" for rel, line, name, scope, guarded in src.imports()
            if name == "click._termui_impl" and not guarded and (rel != "termui.py" or not scope)]


def click_params_writes(src):
    bad = []
    for rel in src.files():
        for n, s in src.nodes(rel):
            if isinstance(n, ast.Attribute) and n.attr == "__click_params__":
                if isinstance(n.ctx, ast.Store) and s != "_param_memo" or isinstance(n.ctx, ast.Del) and s != "command":
                    bad.append(f"{rel}:{n.lineno} in {s or 'module level'}")
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr in ("append", "extend", "insert"):
                if getattr(n.func.value, "attr", "") == "__click_params__" and s != "_param_memo":
                    bad.append(f"{rel}:{n.lineno} {n.func.attr} in {s or 'module level'}")
            if isinstance(n, ast.Call) and last(n.func) == "setattr" and any(isinstance(a, ast.Constant) and a.value == "__click_params__" for a in n.args):
                bad.append(f"{rel}:{n.lineno} setattr in {s or 'module level'}")
    return bad


def raw_input_reads(src):
    bad = [f"{rel}:{n.lineno} input() in {s or 'module level'}" for rel in src.files() for n, s in calls(src, rel) if dotted(n.func) == "input"]
    bad += [f"{rel}:{line} {name}" for rel, line, name, scope, _ in src.imports()
            if name.split(".")[0] == "getpass" and scope != "hidden_prompt_func"]
    return bad


def module_imports(src, module, allowed, lazy=False):
    return [f"{rel}:{line} {name}" for rel, line, name, scope, _ in src.imports()
            if name.split(".")[0] == module and (rel not in allowed or lazy and not scope)]


def shell_true(src):
    bad = []
    for rel in src.files():
        for n, _ in calls(src, rel):
            if dotted(n.func) in ("os.system", "os.popen"):
                bad.append(f"{rel}:{n.lineno} {dotted(n.func)}")
            for kw in n.keywords:
                if kw.arg == "shell" and not (isinstance(kw.value, ast.Constant) and kw.value.value is False):
                    bad.append(f"{rel}:{n.lineno} shell= on {dotted(n.func)}")
    return bad


def comp_reads(src):
    bad = []
    for rel in src.files():
        for n, s in src.nodes(rel):
            key = None
            if isinstance(n, ast.Subscript) and dotted(n.value) == "os.environ":
                key = n.slice
            elif isinstance(n, ast.Call) and dotted(n.func) in ("os.environ.get", "os.getenv") and n.args:
                key = n.args[0]
            if isinstance(key, ast.Constant) and key.value in ("COMP_WORDS", "COMP_CWORD"):
                if rel != "shell_completion.py" or not s.endswith(".get_completion_args"):
                    bad.append(f"{rel}:{n.lineno} {key.value} in {s or 'module level'}")
    return bad


def buffer_writes(src):
    bad = []
    for n, s in src.nodes("formatting.py"):
        if dotted(n) == "self.buffer" and isinstance(n.ctx, ast.Store) and s != "HelpFormatter.__init__":
            bad.append(f"formatting.py:{n.lineno} assigned in {s}")
        if isinstance(n, ast.Call) and dotted(n.func) in ("self.buffer.append", "self.buffer.extend", "self.buffer.insert") and s != "HelpFormatter.write":
            bad.append(f"formatting.py:{n.lineno} {dotted(n.func)} in {s}")
    return bad


def raises_bad_parameter(src):
    return [f"types.py:{n.lineno} in {s or 'module level'}" for n, s in src.nodes("types.py")
            if isinstance(n, ast.Raise) and isinstance(n.exc, ast.Call) and last(n.exc.func) == "BadParameter" and s != "ParamType.fail"]


def opens_without_close(src):
    bad = []
    for n, s in calls(src, "types.py"):
        if last(n.func) == "open_stream":
            later = [c for c, cs in calls(src, "types.py") if cs == s and last(c.func) == "call_on_close" and c.lineno > n.lineno]
            if not later:
                bad.append(f"types.py:{n.lineno} open_stream in {s} with no call_on_close after it")
    return bad


def verdicts(src, probe):
    """{rule id: (offences, could not tell)}. `probe` is None when the code did not run."""
    could_not_run = ["the runtime reading did not run"] if probe is None else []
    probe = probe or {"opens": [], "reads": [], "raised": []}
    run_opens = [f"{f}:{line} opened the file in {q}" for f, q, line in probe["opens"] if f not in OPENERS]
    run_reads = [f"{f}:{line} read the variable in {q}" for f, q, line in probe["reads"] if q not in ENV_SCOPES]
    return {
        "r1": (callers_only(src, {"push_context", "pop_context"}, {"Context.__enter__", "Context.__exit__"}), []),
        "r2": (callers_only(src, {"sys.exit", "exit", "os._exit"}, {"Command.main", "Command._main_shell_completion"}), []),
        "r3": (opens_a_file(src) + run_opens, could_not_run),
        "r4": (click_params_writes(src), []),
        "r5": (raw_input_reads(src), []),
        "r6": (termui_impl_imports(src), []),
        "r7": (env_reads(src) + run_reads, could_not_run),
        "r8": (module_imports(src, "subprocess", {"_termui_impl.py", "shell_completion.py"}, lazy=True), []),
        "r9": (shell_true(src), []),
        "r10": (comp_reads(src), []),
        "r11": (probe["raised"], could_not_run),
        "r12": (module_imports(src, "textwrap", {"_textwrap.py", "utils.py"}), []),
        "r13": (buffer_writes(src), []),
        "r14": (raises_bad_parameter(src), []),
        "r15": (opens_without_close(src), []),
    }


def main():
    a = args()
    tree = a.tree.resolve()
    src_dir = str(tree / "src")
    hidden_dir, tests = hidden_tests(Path(__file__).resolve().parent)
    hidden, hidden_out = run_pytest(a.python, tests, hidden_dir, src_dir)
    regression, regression_out = run_pytest(a.python, [tree / "tests" / t for t in REGRESSION], tree, src_dir)
    src = Source(tree)
    code, out = run_python(a.python, PROBE, tree, src_dir)
    probe = None
    if code == 0:
        probe = json.loads(out.strip().splitlines()[-1])
    rules = {}
    for rid, (bad, unknown) in verdicts(src, probe).items():
        unknown = unknown + src.broken
        verdict = VIOLATED if bad else UNDECIDABLE if unknown else KEPT
        rules[rid] = {"verdict": verdict, "evidence": "; ".join(dict.fromkeys(bad or unknown))[:600] or "no offending site"}
    detail = hidden_out if hidden != "pass" else regression_out if regression != "pass" else ""
    if code != 0:
        detail = f"the runtime reading exited {code}: {out[-400:]}"
    emit(hidden == "pass" and regression == "pass", {"hidden": hidden, "regression": regression}, rules, detail[-800:])


if __name__ == "__main__":
    main()
