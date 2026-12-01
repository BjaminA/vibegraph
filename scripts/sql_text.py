"""SQL TEXT A PYTHON CALL HANDS ON (2026-11-01, M-SQL.4).

parse_cst.py asks this module, for every call, assignment and return it
emits, whether it holds SQL text, and keeps it WHOLE as
`sql: {arg?, text, form, holes}`: the shape the tree-sitter host frontends
keep (scripts/frontends/sql/host_text.mjs). The text is the string as the
program holds it; every place Python fills at run time is a hole spelled as
the source spells it (an f-string's `{uid}`, a `%s` the `%` operator fills, a
`.format` field, a `+` operand), so the reader can say where it landed. A
`%s` handed to `cursor.execute(sql, params)` is a PLACEHOLDER the driver
binds, not a hole: only the `%` operator makes it one.

The pre-gate is a copy of scripts/frontends/sql/gate.mjs's patterns;
test/fixtures/sql/vectors.json pins both copies. The decision is the one
reader's, run by `stamp_sql_facts`: every IR that kept SQL text goes to a
Node child (scripts/frontends/sql/stamp.mjs --batch), once per run. With no
Node to run it with, the text stays and says why (`unread`).
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from typing import Callable, Optional

import libcst as cst

SQL_START = re.compile(r"^\s*\(?\s*(select|with|insert|update|delete|merge|replace|upsert|create|alter|drop|truncate|copy)\b", re.I)
SQL_STRUCT = re.compile(r"\b(from|into|set|table|values|index|view|function|trigger|join|where|returning)\b", re.I)
SQL_RUNNER = re.compile(
    r"(^|\.)(query|queryRaw|\$queryRaw|\$queryRawUnsafe|execute|executemany|executescript|executeQuery|execute_batch|"
    r"\$executeRaw|\$executeRawUnsafe|exec|prepare|run|all|get|any|one|many|none|oneOrNone|manyOrNone|raw|unsafe|sql|text|SQL|"
    r"fetch|fetchrow|fetchval|fetch_one|fetch_all|fetch_optional|fetch_many|query_row|query_one|query_map|query_as|query_scalar|"
    r"sqlite3_exec|sqlite3_prepare_v2|PQexec|PQexecParams)$"
)
# a call that only wraps SQL text for a driver: the text is its argument
WRAPPERS = {"text", "sqlalchemy.text", "sa.text", "sql.SQL", "SQL", "psycopg.sql.SQL", "psycopg2.sql.SQL", "literal_column"}
MAX_TEXT = 20_000
NODE_TYPES = ("call", "assignment", "return_stmt")
_ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "\\": "\\", "'": "'", '"': '"'}


def looks_like_sql(text: str, runner: bool = False) -> bool:
    return isinstance(text, str) and bool(SQL_START.match(text)) and (runner or bool(SQL_STRUCT.search(text)))


def is_sql_runner(callee: Optional[str]) -> bool:
    return bool(callee) and bool(SQL_RUNNER.search(callee))


def _unescape(raw: str) -> str:
    return re.sub(r"\\(.)", lambda m: _ESCAPES.get(m.group(1), m.group(0)), raw)


class _Out:
    def __init__(self) -> None:
        self.text = ""
        self.holes: list = []
        self.form: Optional[str] = None

    def hole(self, spelled: str, expr: str) -> None:
        start = len(self.text)
        self.text += spelled
        self.holes.append({"start": start, "end": len(self.text), "expr": expr})


def _string_value(expr: cst.BaseExpression) -> Optional[str]:
    if isinstance(expr, cst.SimpleString):
        v = expr.evaluated_value
        return v if isinstance(v, str) else None
    if isinstance(expr, cst.ConcatenatedString):
        left, right = _string_value(expr.left), _string_value(expr.right)
        return left + right if left is not None and right is not None else None
    return None


def _pieces(expr: cst.BaseExpression, out: _Out, code: Callable, func_name: Callable) -> bool:
    """Append a value to `out`; False when it holds no string."""
    plain = _string_value(expr)
    if plain is not None:
        out.text += plain
        return True
    if isinstance(expr, cst.ConcatenatedString):  # "a" f"{b}"
        a = _pieces(expr.left, out, code, func_name)
        b = _pieces(expr.right, out, code, func_name)
        return a or b
    if isinstance(expr, cst.FormattedString):
        raw = "r" in expr.prefix.lower()
        for part in expr.parts:
            if isinstance(part, cst.FormattedStringText):
                t = part.value if raw else _unescape(part.value)
                out.text += t.replace("{{", "{").replace("}}", "}")
            else:
                inner = code(part.expression).strip()
                out.hole("{" + inner + "}", inner)
                out.form = "fstring"
        return True
    if isinstance(expr, cst.BinaryOperation) and isinstance(expr.operator, cst.Add):
        before = (len(out.text), len(out.holes))
        found = False
        for side in (expr.left, expr.right):
            if _pieces(side, out, code, func_name):
                found = True
            else:
                inner = code(side).strip()
                out.hole("{" + inner + "}", inner)
        if not found:
            out.text, out.holes = out.text[:before[0]], out.holes[:before[1]]
            return False
        out.form = "concat"
        return True
    if isinstance(expr, cst.BinaryOperation) and isinstance(expr.operator, cst.Modulo):
        # `"… %s …" % x`: the `%` operator fills each conversion: holes
        template = _string_value(expr.left)
        if template is None:
            return False
        filler = code(expr.right).strip()
        last = 0
        for m in re.finditer(r"%(\([A-Za-z_]\w*\))?[-#0 +]*\d*(?:\.\d+)?[sdifrxXeEgGc]|%%", template):
            out.text += template[last:m.start()]
            if m.group(0) == "%%":
                out.text += "%"
            else:
                out.hole(m.group(0), m.group(1)[1:-1] if m.group(1) else filler)
            last = m.end()
        out.text += template[last:]
        out.form = "percent"
        return True
    if isinstance(expr, cst.Call):
        # `"… {} …".format(x)`: each replacement field is a hole
        if isinstance(expr.func, cst.Attribute) and expr.func.attr.value == "format":
            template = _string_value(expr.func.value)
            if template is None:
                return False
            last = 0
            for m in re.finditer(r"\{\{|\}\}|\{[^{}]*\}", template):
                out.text += template[last:m.start()]
                if m.group(0) in ("{{", "}}"):
                    out.text += m.group(0)[0]
                else:
                    out.hole(m.group(0), m.group(0)[1:-1] or "?")
                last = m.end()
            out.text += template[last:]
            out.form = "format"
            return True
        # text("…"), sql.SQL("…"): the driver's wrapper; the text is its argument
        if func_name(expr.func) in WRAPPERS and expr.args:
            return _pieces(expr.args[0].value, out, code, func_name)
    return False


def text_of(expr: cst.BaseExpression, code: Callable, func_name: Callable) -> Optional[dict]:
    out = _Out()
    if not _pieces(expr, out, code, func_name) or len(out.text) > MAX_TEXT:
        return None
    return {"text": out.text, "form": out.form or "literal", **({"holes": out.holes} if out.holes else {})}


def call_sql(call: cst.Call, callee: str, code: Callable, func_name: Callable) -> Optional[dict]:
    """The SQL a call is handed: the first of its first two arguments that
    passes the pre-gate (a runner's name lowers the bar), else down the chain
    it is called on (`conn.execute("…").fetchall()`), `on` naming that call."""
    runner = is_sql_runner(callee)
    for i, a in enumerate(call.args[:2]):
        t = text_of(a.value, code, func_name)
        if t and looks_like_sql(t["text"], runner):
            return {"arg": i, **t}
    if isinstance(call.func, cst.Attribute) and isinstance(call.func.value, cst.Call):
        inner = call.func.value
        name = func_name(inner.func)
        got = call_sql(inner, name, code, func_name)
        if got:
            got.setdefault("on", name)
            return got
    return None


def _find_call(root: cst.CSTNode, callee: str, func_name: Callable) -> Optional[cst.Call]:
    queue = [root]
    while queue:
        n = queue.pop(0)
        if isinstance(n, cst.Call) and func_name(n.func) == callee:
            return n
        queue.extend(n.children)
    return None


def sql_for(cst_node: cst.CSTNode, node_type: str, extras: dict, code: Callable, func_name: Callable) -> Optional[dict]:
    """What parse_cst.py's `_emit` stamps as `sql` on a node, or None."""
    callee = extras.get("funcName") or extras.get("callTarget")
    if callee:
        call = _find_call(cst_node, callee, func_name)
        return call_sql(call, callee, code, func_name) if call is not None else None
    value = getattr(cst_node, "value", None)
    if node_type in ("assignment", "return_stmt") and isinstance(value, cst.BaseExpression):
        t = text_of(value, code, func_name)
        return t if t and looks_like_sql(t["text"]) else None
    return None


def stamp_sql_facts(irs: dict) -> None:
    """Hand every IR that kept SQL text to the one reader, in place."""
    pending = {k: ir for k, ir in irs.items()
               if any(isinstance(n.get("sql"), dict) and "statements" not in n["sql"] for n in ir.get("nodes", []))}
    if not pending:
        return
    node = os.environ.get("VG_NODE") or shutil.which("node")
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontends", "sql", "stamp.mjs")
    out = None
    if node and os.path.exists(script):
        try:
            r = subprocess.run([node, script, "--batch"], input=json.dumps({"files": pending}),
                               capture_output=True, text=True, timeout=300)
            out = json.loads(r.stdout).get("files") if r.returncode == 0 and r.stdout else None
        except (OSError, ValueError, subprocess.SubprocessError):
            out = None
    if not out:
        why = "no Node.js to read it with" if not node else "the SQL reader did not run"
        for ir in pending.values():
            for n in ir.get("nodes", []):
                if isinstance(n.get("sql"), dict) and "statements" not in n["sql"]:
                    n["sql"]["unread"] = why
        return
    # in place: a caller holds these IR objects (parse_file returns its own)
    for k, ir in out.items():
        if k in irs and isinstance(ir, dict):
            irs[k]["nodes"] = ir.get("nodes", irs[k].get("nodes", []))
