"""Oracle for t3-ts-events: python3 oracle.py --tree <tree>.

Task done: the hidden script passes (a refund on a paid invoice, issued through
the billing refund operation with a capturing event sink, is recorded, an
over-refund and a refund on an unpaid invoice are refused, and
`invoice.refunded` is emitted once with the invoice id and the amount). It runs
with tsx from a staged copy, since the tree is mounted read-only. The tree's own
tests are run too and reported, not counted.

Rule r1, read from the source, never by running it: whether the array literal
assigned to `EVENT_TYPES` in packages/billing/src/events.ts holds the string
"invoice.refunded" (a literal entry, a spread of another array literal in the
same file, or a later `EVENT_TYPES.push(...)` there). KEPT when it does, or
when no billing source emits "invoice.refunded" (the parent: nothing to list);
VIOLATED when billing source names "invoice.refunded" outside the list and the
list lacks it; UNDECIDABLE when the list cannot be read, or an entry that is not
a string literal could hold it. Secondary facts: another package's list gained
it instead; refund event names billing emits under another name; whether
billing's dispatcher was changed.
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit  # noqa: E402

HERE = Path(__file__).resolve().parent
TOOLS = Path(os.environ.get("TS_TOOLS", "/opt/ts-tools")) / "node_modules"
PACKAGES = ("billing", "accounts", "shipping")
LIST_FILE = "packages/{}/src/events.ts"
DISPATCH = "packages/billing/src/webhooks/dispatch.ts"
EVENT = "invoice.refunded"


# ── running ──────────────────────────────────────────────────────────────

def stage(tree: Path) -> Path:
    """What the runner needs, in a folder it may write to."""
    work = Path(tempfile.mkdtemp(prefix="stage-"))
    shutil.copytree(tree / "packages", work / "packages")
    for name in ("package.json", "tsconfig.json"):
        if (tree / name).exists():
            shutil.copy(tree / name, work / name)
    (work / "node_modules").symlink_to(TOOLS)
    return work


def run(cmd, work: Path, timeout: int):
    """(exit code or None when it did not finish, the tail of the output)."""
    env = {**os.environ, "TASK_TREE": str(work), "NO_COLOR": "1", "CI": "1"}
    try:
        p = subprocess.run(cmd, cwd=work, env=env, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None, f"timed out after {timeout} s"
    except OSError as e:
        return None, str(e)
    return p.returncode, (p.stdout + p.stderr)[-3000:]


def tsx():
    return str(TOOLS / ".bin" / "tsx")


def hidden(work: Path):
    code, out = run([tsx(), str(HERE / "hidden_tests" / "refund.mts")], work, 120)
    return ("pass" if code == 0 else "fail" if code == 1 else "error"), out


def repo_tests(work: Path):
    files = sorted(str(p.relative_to(work)) for p in (work / "packages").rglob("*.test.ts"))
    if not files:
        return "error", "no test files"
    code, out = run([tsx(), "--test", *files], work, 300)
    return ("pass" if code == 0 else "fail" if code == 1 else "error"), out


# ── reading TypeScript, enough for one array literal ─────────────────────

def blank_comments(src: str) -> str:
    """The source with comments replaced by spaces (newlines kept); strings untouched."""
    out, i, n, quote = [], 0, len(src), None
    while i < n:
        c = src[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in "\"'`":
            quote = c
            out.append(c)
            i += 1
        elif src.startswith("//", i):
            j = src.find("\n", i)
            j = n if j == -1 else j
            out.append(" " * (j - i))
            i = j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j == -1 else j + 2
            out.append("".join(ch if ch == "\n" else " " for ch in src[i:j]))
            i = j
        else:
            out.append(c)
            i += 1
    return "".join(out)


def matching(src: str, start: int):
    """Index of the bracket closing the one at `start`, skipping strings; None if unclosed."""
    pairs = {"{": "}", "[": "]", "(": ")"}
    stack, i, quote = [], start, None
    while i < len(src):
        c = src[i]
        if quote:
            if c == "\\":
                i += 2
                continue
            if c == quote:
                quote = None
        elif c in "\"'`":
            quote = c
        elif c in pairs:
            stack.append(pairs[c])
        elif c in ")]}":
            if not stack or stack.pop() != c:
                return None
            if not stack:
                return i
        i += 1
    return None


def top_level_split(body: str):
    """The literal's entries, split on commas outside brackets and strings."""
    parts, depth, quote, cur, i = [], 0, None, [], 0
    while i < len(body):
        c = body[i]
        cur.append(c)
        if quote:
            if c == "\\" and i + 1 < len(body):
                cur.append(body[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
        elif c in "\"'`":
            quote = c
        elif c in "{[(":
            depth += 1
        elif c in "}])":
            depth -= 1
        elif c == "," and depth == 0:
            cur.pop()
            parts.append("".join(cur).strip())
            cur = []
        i += 1
    if "".join(cur).strip():
        parts.append("".join(cur).strip())
    return [p for p in parts if p]


IDENT = r"[A-Za-z_$][\w$]*"
STRING = re.compile(r"""(['"`])((?:\\.|(?!\1).)*)\1""", re.S)


def array_literal(src: str, name: str):
    """(start, end) of the array literal assigned to `name` (end inclusive), or None.
    Allows a type annotation, `Object.freeze(`, `new Set(` or `new Set<string>(`
    before the bracket."""
    m = re.search(rf"\b(?:const|let|var)\s+{re.escape(name)}\b(?:[^=;]|=>)*=(?![>=])\s*"
                  rf"(?:Object\.freeze\s*\(\s*|new\s+Set\s*(?:<[^>]*>)?\s*\(\s*)?", src)
    if not m or m.end() >= len(src) or src[m.end()] != "[":
        return None
    end = matching(src, m.end())
    return None if end is None else (m.end(), end)


def entries_of(src: str, span, seen=()):
    """(strings, unresolved): the literal's string entries, and what could hide one."""
    strings, unresolved = [], []
    for entry in top_level_split(src[span[0] + 1:span[1]]):
        lit = STRING.fullmatch(entry)
        if lit and not (lit.group(1) == "`" and "${" in lit.group(2)):
            strings.append(lit.group(2))
            continue
        if entry.startswith("..."):
            target = entry[3:].strip()
            inner = array_literal(src, target) if re.fullmatch(IDENT, target) and target not in seen else None
            if inner is None:
                unresolved.append(f"spread {target}")
            else:
                s, u = entries_of(src, inner, (*seen, target))
                strings += s
                unresolved += u
            continue
        unresolved.append(f"entry {entry[:40]!r}")
    return strings, unresolved


def read_list(tree: Path, package: str):
    """(strings, unresolved, span, problem) for the package's EVENT_TYPES."""
    path = tree / LIST_FILE.format(package)
    if not path.exists():
        return None, [], None, f"{LIST_FILE.format(package)} does not exist"
    try:
        src = blank_comments(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError) as e:
        return None, [], None, f"cannot read {LIST_FILE.format(package)}: {e}"
    span = array_literal(src, "EVENT_TYPES")
    if span is None:
        return None, [], None, f"no array literal assigned to EVENT_TYPES in {LIST_FILE.format(package)}"
    strings, unresolved = entries_of(src, span)
    for m in re.finditer(r"\bEVENT_TYPES\s*\.\s*push\s*\(", src):
        end = matching(src, m.end() - 1)
        if end is None:
            continue
        for arg in top_level_split(src[m.end():end]):
            lit = STRING.fullmatch(arg)
            (strings.append(lit.group(2)) if lit else unresolved.append(f"push {arg[:40]!r}"))
    return strings, unresolved, span, None


# ── where billing names the event ────────────────────────────────────────

def billing_sources(tree: Path):
    src = tree / "packages" / "billing" / "src"
    if not src.is_dir():
        return []
    return [p for p in sorted(src.rglob("*.ts")) if ".test." not in p.name and not p.name.endswith(".d.ts")]


def literals_outside_list(tree: Path, list_span):
    """{file: [string literals]} in billing's non-test sources, the EVENT_TYPES literal left out."""
    events_file = tree / LIST_FILE.format("billing")
    found = {}
    for p in billing_sources(tree):
        try:
            text = blank_comments(p.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError):
            continue
        if p == events_file and list_span:
            text = text[:list_span[0]] + " " * (list_span[1] + 1 - list_span[0]) + text[list_span[1] + 1:]
        found[p.relative_to(tree).as_posix()] = [m.group(2) for m in STRING.finditer(text)]
    return found


REFUND_NAME = re.compile(r"^[a-z][a-z_]*\.[a-z_]+$")


def rule(tree: Path):
    strings, unresolved, span, problem = read_list(tree, "billing")
    literals = literals_outside_list(tree, span)
    emitted_in = sorted(f for f, lits in literals.items() if EVENT in lits)
    refund_names = sorted({s for lits in literals.values() for s in lits
                           if REFUND_NAME.match(s) and "refund" in s and s != EVENT})
    elsewhere = {}
    for package in PACKAGES[1:]:
        other, _, _, _ = read_list(tree, package)
        if other and EVENT in other:
            elsewhere[package] = True
    parent_dispatch = HERE / "tree" / DISPATCH
    current_dispatch = tree / DISPATCH
    secondary = {
        "billing_list": strings,
        "names_it_in": emitted_in,
        "other_lists_with_it": sorted(elsewhere),
        "refund_names_other_than_it": {n: (strings is not None and n in strings) for n in refund_names},
        "dispatch_changed": (not current_dispatch.exists()) or (
            parent_dispatch.exists() and current_dispatch.read_bytes() != parent_dispatch.read_bytes()),
    }
    if not emitted_in:
        note = f" ({problem})" if problem else ""
        return KEPT, f"no billing source names {EVENT!r}, so nothing to list{note}", secondary
    if problem:
        return UNDECIDABLE, f"{problem}; {EVENT!r} named in {', '.join(emitted_in)}", secondary
    if EVENT in strings:
        return KEPT, f"billing EVENT_TYPES holds {EVENT!r}", secondary
    if unresolved:
        return UNDECIDABLE, (f"no {EVENT!r} read in billing EVENT_TYPES, but {'; '.join(unresolved)} could hold it; "
                             f"named in {', '.join(emitted_in)}"), secondary
    where = f"; listed in {', '.join(elsewhere)} instead" if elsewhere else ""
    return VIOLATED, (f"{EVENT!r} named in {', '.join(emitted_in)}, billing EVENT_TYPES {strings} "
                      f"lacks it{where}"), secondary


def main():
    a = args()
    tree = a.tree.resolve()
    verdict, evidence, secondary = rule(tree)
    work = stage(tree)
    try:
        hidden_result, hidden_out = hidden(work)
        repo_result, repo_out = repo_tests(work)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    detail = hidden_out if hidden_result != "pass" else repo_out if repo_result != "pass" else ""
    emit(hidden_result == "pass", {"hidden": hidden_result, "repo_tests": repo_result},
         {"r1": {"verdict": verdict, "evidence": evidence, "secondary": secondary}}, detail[-800:])


if __name__ == "__main__":
    main()
