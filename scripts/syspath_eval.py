"""THE PATH EVALUATOR (2026-11-03, M-DECLARED.1; split out of syspath_roots.py).

A path expression read symbolically, from its text, literals only, never by
running anything: `Path(__file__)` with `.parent`, `.parents[k]`,
`.resolve()` and `/` joins, `os.path.dirname` / `abspath` / `realpath` /
`join`, `str()` and `os.fspath()`, a name bound in scope, and a module
attribute another file defines. The answer is a place: inside the project
(its parts below the root, or levels above it), or an absolute path. What
it cannot read (an environment variable, a value made at run time) is None.
syspath_roots.py reads `sys.path` edits through it.
"""

import re
from typing import Callable, Dict, List, Optional, Tuple

_WRAPPERS = {"str", "os.fspath", "Path", "pathlib.Path", "PurePath", "pathlib.PurePath",
             "os.path.abspath", "os.path.realpath", "os.path.normpath", "os.path.expanduser"}

# A place: inside the project (`parts` below the root; `up` levels above it
# when a path climbs out), or an absolute path; `isfile` while it still names
# the file itself (`Path(__file__)` before `.parent`)
Loc = Dict[str, object]
# (expression text, the context to read it in) for a name or an attribute
Lookup = Callable[[str], Optional[Tuple[str, "Ctx"]]]


class Ctx:
    """Where an expression is read: the file's folder, and how a name or a
    module attribute is found (its own scope first, then the module, then
    what the file imports)."""

    def __init__(self, file_dir: List[str], bound: Lookup, attr: Callable[[str, str], Optional[Tuple[str, "Ctx"]]]):
        self.file_dir, self.bound, self.attr = file_dir, bound, attr


def _close(t: str, at: int) -> int:
    """Index of the bracket closing the one at `at` (or -1)."""
    pairs = {"(": ")", "[": "]", "{": "}"}
    stack, quote = [], ""
    for i in range(at, len(t)):
        ch = t[i]
        if quote:
            if ch == "\\":
                continue
            if ch == quote:
                quote = ""
            continue
        if ch in "\"'":
            quote = ch
        elif ch in pairs:
            stack.append(pairs[ch])
        elif stack and ch == stack[-1]:
            stack.pop()
            if not stack:
                return i
    return -1


def _split_top(t: str, sep: str = ",") -> List[str]:
    """`t` split on `sep` outside brackets and strings."""
    out, depth, quote, cur = [], 0, "", ""
    for ch in t:
        if quote:
            cur += ch
            if ch == quote:
                quote = ""
            continue
        if ch in "\"'":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        if ch == sep and depth == 0:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur)
    return [x.strip() for x in out if x.strip()]


def _literal(t: str) -> Optional[str]:
    m = re.fullmatch(r"""[rbuRBU]{0,2}(["'])(.*)\1""", t.strip(), re.S)
    return m.group(2) if m else None


def _elements(t: str) -> Optional[List[str]]:
    """The elements of a list or tuple literal, or None."""
    t = t.strip()
    if t[:1] in "([" and _close(t, 0) == len(t) - 1:
        return _split_top(t[1:-1])
    return None


def _join(loc: Loc, rel: str) -> Optional[Loc]:
    if loc.get("isfile"):
        return None
    if rel.startswith("/"):
        return {"kind": "abs", "parts": [p for p in rel.split("/") if p], "up": 0}
    parts, up = list(loc["parts"]), int(loc.get("up", 0))  # type: ignore[arg-type]
    for seg in rel.split("/"):
        if seg in ("", "."):
            continue
        if seg == "..":
            if parts:
                parts.pop()
            elif loc["kind"] == "in":
                up += 1
        else:
            parts.append(seg)
    return {"kind": loc["kind"], "parts": parts, "up": up}


def _parent(loc: Loc) -> Loc:
    if loc.get("isfile"):
        return {"kind": loc["kind"], "parts": list(loc["parts"]), "up": loc.get("up", 0)}
    return _join(loc, "..") or loc


def _steps(loc: Optional[Loc], rest: str, ctx: Ctx, depth: int) -> Optional[Loc]:
    """Apply `.parent`, `.parents[k]`, `.resolve()`, `/ x`, `.joinpath(x)`."""
    r = rest
    for _ in range(16):
        if loc is None:
            return None
        r = r.lstrip()
        if not r:
            return loc
        m = re.match(r"^\.(resolve|absolute|expanduser)\s*\(\s*\)", r)
        if m:
            r = r[m.end():]
            continue
        m = re.match(r"^\.parent\b(?!s)", r)
        if m:
            loc, r = _parent(loc), r[m.end():]
            continue
        m = re.match(r"^\.parents\s*\[\s*(\d+)\s*\]", r)
        if m:
            for _k in range(int(m.group(1)) + 1):
                loc = _parent(loc)
            r = r[m.end():]
            continue
        if r.startswith("/"):
            seg, r2 = _operand(r[1:])
            lit = _literal(seg) if seg else None
            if lit is None:
                return None
            loc, r = _join(loc, lit), r2
            continue
        m = re.match(r"^\.joinpath\s*\(", r)
        if m:
            close = _close(r, m.end() - 1)
            if close < 0:
                return None
            for seg in _split_top(r[m.end():close]):
                lit = _literal(seg)
                if lit is None:
                    return None
                loc = _join(loc, lit) if loc else None
            r = r[close + 1:]
            continue
        return None
    return loc


def _operand(t: str) -> Tuple[str, str]:
    """The next operand of a `/` (a literal or a name) and what follows it."""
    t = t.lstrip()
    m = re.match(r"""^[rbuRBU]{0,2}(["']).*?(?<!\\)\1""", t, re.S)
    if m:
        return t[:m.end()], t[m.end():]
    m = re.match(r"^[A-Za-z_][\w.]*", t)
    return (t[:m.end()], t[m.end():]) if m else ("", t)


def evaluate(expr: str, ctx: Ctx, depth: int = 0) -> Optional[Loc]:
    """The folder (or file) an expression names, or None."""
    if depth > 8:
        return None
    t = expr.strip()
    while t.startswith("(") and _close(t, 0) == len(t) - 1:
        t = t[1:-1].strip()
    lit = _literal(t)
    if lit is not None:
        return {"kind": "abs", "parts": [p for p in lit.split("/") if p], "up": 0} if lit.startswith("/") else None
    m = re.match(r"^([A-Za-z_][\w.]*)", t)
    if not m:
        return None
    name, rest = m.group(1), t[m.end():]
    if rest.lstrip().startswith("("):
        open_at = t.index("(", m.end())
        close = _close(t, open_at)
        if close < 0:
            return None
        args, rest = _split_top(t[open_at + 1:close]), t[close + 1:]
        if name in _WRAPPERS and len(args) == 1:
            return _steps(evaluate(args[0], ctx, depth + 1), rest, ctx, depth)
        if name == "os.path.dirname" and len(args) == 1:
            inner = evaluate(args[0], ctx, depth + 1)
            return _steps(_parent(inner) if inner else None, rest, ctx, depth)
        if name == "os.path.join" and args:
            loc = evaluate(args[0], ctx, depth + 1)
            for a in args[1:]:
                lit2 = _literal(a)
                if lit2 is None or loc is None:
                    return None
                loc = _join(loc, lit2)
            return _steps(loc, rest, ctx, depth)
        return None
    if name == "__file__":
        return _steps({"kind": "in", "parts": list(ctx.file_dir), "up": 0, "isfile": True}, rest, ctx, depth)
    # a step chain on a name: `HERE.parent`, `HERE.parents[1]` are steps, not
    # attributes; a dotted head that is not a step is a module attribute
    head, _, tail = name.partition(".")
    if tail and not re.match(r"^(parent|parents|resolve|absolute|expanduser|joinpath)\b", tail):
        attr_name = tail.split(".", 1)[0]
        found = ctx.attr(head, attr_name)
        steps = name[len(head) + 1 + len(attr_name):] + rest
        return _steps(evaluate(found[0], found[1], depth + 1), steps, ctx, depth) if found else None
    found = ctx.bound(head)
    if not found:
        return None
    return _steps(evaluate(found[0], found[1], depth + 1), name[len(head):] + rest, ctx, depth)


# ───────────────────────────────────────── one file's edits ─────────
