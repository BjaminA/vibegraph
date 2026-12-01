"""ENVIRONMENT VARIABLES A PYTHON FILE READS (2026-09-28; moved out of
parse_cst.py 2026-11-04).

By name: `os.environ["X"]`, `os.environ.get("X")`, `os.getenv("X")`, and the
spellings an import makes (`from os import environ as e`, `import os as o`).
A subscript is not a call, so no IR node carries it; the reads ride the IR
root as `envReads`.

2026-11-04 (a field review: configuration read through an alias or a helper
reported NONE, and an empty line reads as "reads no configuration"). Resolved
through libcst's own scopes, never by spelling alone:

  alias     `env = os.environ`, then `env["X"]` / `env.get("X")`: read as
            through os.environ (`via: "alias"`), where the use resolves to
            that one assignment (a parameter of the same name, a second
            assignment or a rebind means the file does not say);
  helper    a function whose body reads the environment by one of its
            parameters (`def need(k): return os.environ[k]`): a call with a
            literal argument reads that name (`via: "helper"`); its own
            computed read is answered by its callers;
  computed  a read whose name is decided at run time (`os.environ[key]`, a
            helper called with a variable): `envComputed: [{line, form}]`,
            so every reader says how many were not resolved.

Not followed: a helper another module defines, and an alias passed in.
"""

from typing import List, Optional

import libcst as cst
import libcst.metadata as meta


class EnvReadCollector(cst.CSTVisitor):
    METADATA_DEPENDENCIES = (meta.PositionProvider, meta.ParentNodeProvider, meta.ScopeProvider)
    _EXIT_CALLS = ("sys.exit", "exit", "quit", "os._exit", "abort")

    def __init__(self, module: cst.Module):
        self._module = module
        self.reads: List[dict] = []
        self.computed: List[dict] = []
        self._obj = {"os.environ", "environ"}
        self._calls = {"os.environ.get", "environ.get", "os.getenv", "getenv"}
        self._assigns: list = []
        self._fns: list = []
        self._subs: list = []
        self._call_nodes: list = []
        self._pending: list = []  # subscripts and calls in traversal order, the order reads were always emitted in

    # ── collection: decided at the end, once every alias and helper is known ──

    def visit_Import(self, node: cst.Import) -> None:
        for a in node.names:
            if self._code(a.name) == "os" and a.asname is not None and isinstance(a.asname.name, cst.Name):
                o = a.asname.name.value
                self._obj.add(f"{o}.environ")
                self._calls.update({f"{o}.environ.get", f"{o}.getenv"})

    def visit_ImportFrom(self, node: cst.ImportFrom) -> None:
        if node.module is None or self._code(node.module) != "os" or isinstance(node.names, cst.ImportStar):
            return
        for a in node.names:
            name = self._code(a.name)
            bound = a.asname.name.value if a.asname is not None and isinstance(a.asname.name, cst.Name) else name
            if name == "environ":
                self._obj.add(bound)
                self._calls.add(f"{bound}.get")
            elif name == "getenv":
                self._calls.add(bound)

    def visit_Assign(self, node: cst.Assign) -> None:
        self._assigns.append(node)

    def visit_FunctionDef(self, node: cst.FunctionDef) -> None:
        self._fns.append(node)

    def visit_Subscript(self, node: cst.Subscript) -> None:
        self._subs.append(node)
        self._pending.append(node)

    def visit_Call(self, node: cst.Call) -> None:
        self._call_nodes.append(node)
        self._pending.append(node)

    def leave_Module(self, original_node: cst.Module) -> None:
        self._alias_targets = {id(a.targets[0].target) for a in self._assigns
                               if len(a.targets) == 1 and isinstance(a.targets[0].target, cst.Name) and self._code(a.value) in self._obj}
        self._helpers = {}
        self._absorbed = set()
        for fn in self._fns:
            params = [p.name.value for p in fn.params.params]
            for sub in self._subs:
                if not self._inside(sub, fn) or not self._envish(sub.value):
                    continue
                idx = self._name_index(sub)
                if idx is not None and idx in params:
                    self._helpers[id(fn)] = params.index(idx)
                    self._absorbed.add(id(sub))
            for call in self._call_nodes:
                if not self._inside(call, fn) or not self._is_env_call(call) or not call.args:
                    continue
                arg = call.args[0].value
                if isinstance(arg, cst.Name) and arg.value in params:
                    self._helpers[id(fn)] = params.index(arg.value)
                    self._absorbed.add(id(call))
        for node in self._pending:
            if isinstance(node, cst.Subscript):
                self._read_subscript(node)
            else:
                self._read_call(node)
        self.computed.sort(key=lambda r: r["line"])

    # ── resolution ──

    def _code(self, node) -> str:
        return self._module.code_for_node(node)

    def _parent(self, node):
        try:
            return self.get_metadata(meta.ParentNodeProvider, node)
        except KeyError:
            return None

    def _line(self, node) -> int:
        return self.get_metadata(meta.PositionProvider, node).start.line

    def _inside(self, node, fn) -> bool:
        p = self._parent(node)
        while p is not None:
            if p is fn:
                return True
            p = self._parent(p)
        return False

    def _resolves_to(self, name: cst.Name):
        """The one assignment a name resolves to here, or None (none, several, a builtin)."""
        try:
            scope = self.get_metadata(meta.ScopeProvider, name)
        except KeyError:
            return None
        if scope is None or name.value not in scope:
            return None
        found = list(scope[name.value])
        return getattr(found[0], "node", None) if len(found) == 1 else None

    def _is_alias(self, node) -> bool:
        if not isinstance(node, cst.Name):
            return False
        target = self._resolves_to(node)
        return target is not None and id(target) in self._alias_targets

    def _envish(self, node) -> bool:
        return self._code(node) in self._obj or self._is_alias(node)

    def _is_env_call(self, call: cst.Call) -> bool:
        if self._code(call.func) in self._calls:
            return True
        f = call.func
        return isinstance(f, cst.Attribute) and f.attr.value == "get" and self._is_alias(f.value)

    def _helper_index(self, call: cst.Call) -> Optional[int]:
        if not isinstance(call.func, cst.Name):
            return None
        target = self._resolves_to(call.func)
        return self._helpers.get(id(target)) if isinstance(target, cst.FunctionDef) else None

    @staticmethod
    def _name_index(sub: cst.Subscript) -> Optional[str]:
        if len(sub.slice) != 1 or not isinstance(sub.slice[0].slice, cst.Index):
            return None
        v = sub.slice[0].slice.value
        return v.value if isinstance(v, cst.Name) else None

    @staticmethod
    def _literal(node) -> Optional[str]:
        if isinstance(node, cst.SimpleString):
            v = node.evaluated_value
            return v if isinstance(v, str) and v else None
        return None

    def _via(self, obj) -> dict:
        return {} if self._code(obj) in self._obj else {"via": "alias"}

    def _read_subscript(self, node: cst.Subscript) -> None:
        if len(node.slice) != 1 or not self._envish(node.value):
            return
        if isinstance(self._parent(node), (cst.AssignTarget, cst.Del)):
            return  # `os.environ["X"] = v` SETS the variable; it is not a read
        el = node.slice[0].slice
        if not isinstance(el, cst.Index):
            return
        name = self._literal(el.value)
        if name:
            self._add(node, name, "index", "throws", extra=self._via(node.value))  # a missing key raises KeyError
        elif id(node) not in self._absorbed:
            self.computed.append({"line": self._line(node), "form": "index", **self._via(node.value)})

    def _read_call(self, node: cst.Call) -> None:
        helper = self._helper_index(node)
        if helper is not None:
            arg = next((a.value for i, a in enumerate(node.args) if i == helper and a.keyword is None), None)
            name = self._literal(arg) if arg is not None else None
            extra = {"via": "helper", "helper": node.func.value}
            if name:
                self._add(node, name, "call", None, extra=extra)
            elif arg is not None:
                self.computed.append({"line": self._line(node), "form": "call", **extra})
            return
        if not self._is_env_call(node) or not node.args:
            return
        name = self._literal(node.args[0].value)
        extra = {"via": "alias"} if isinstance(node.func, cst.Attribute) and self._is_alias(node.func.value) else {}
        if name:
            # `.get("X", default)` / `getenv("X", default)`: a default None is no default
            default = next((a.value for a in node.args[1:2] if a.keyword is None), None) or next((a.value for a in node.args if a.keyword and a.keyword.value == "default"), None)
            fallback = None if default is None or (isinstance(default, cst.Name) and default.value == "None") else "empty" if self._is_empty(default) else "value"
            self._add(node, name, "call", fallback, default, extra=extra)
        elif id(node) not in self._absorbed:
            self.computed.append({"line": self._line(node), "form": "call", **extra})

    # ── what an unset value does (unchanged from parse_cst.py) ──

    @staticmethod
    def _is_empty(node) -> bool:
        return isinstance(node, cst.SimpleString) and node.evaluated_value == ""

    def _shape(self, node, fallback: Optional[str]) -> dict:
        """2026-10-17 - what an UNSET value does at this read (the JS/TS
        frontend's readShape, in Python): `fallback` value / empty / throws,
        `use` split / exit-silent / exit-loud. Only what is known is
        emitted, so a bare read stays byte-identical."""
        out: dict = {}
        expr, p = node, self._parent(node)
        if isinstance(p, cst.BooleanOperation) and isinstance(p.operator, cst.Or) and p.left is expr:
            fallback = "empty" if self._is_empty(p.right) else "value"
            value = self._value_of(p.right) if fallback == "value" else None
            if value is not None:
                out["default"] = value
            expr, p = p, self._parent(p)
        if isinstance(p, cst.Attribute) and p.value is expr:
            gp = self._parent(p)
            if isinstance(gp, cst.Call) and gp.func is p:
                if fallback is None:
                    fallback = "throws"  # a method on None
                elif p.attr.value == "split":
                    out["use"] = "split"
        elif isinstance(p, cst.UnaryOperation) and isinstance(p.operator, cst.Not):
            child, up = p, self._parent(p)
            while isinstance(up, cst.BooleanOperation):
                child, up = up, self._parent(up)
            if isinstance(up, cst.If) and up.test is child:
                body = up.body.body
                smalls = [s for st in body[:3] for s in (st.body if isinstance(st, cst.SimpleStatementLine) else [])] if isinstance(up.body, cst.IndentedBlock) else list(body)
                for s in smalls[:3]:
                    if isinstance(s, cst.Raise) or (isinstance(s, cst.Expr) and isinstance(s.value, cst.Call) and self._code(s.value.func) in self._EXIT_CALLS):
                        out["use"] = "exit-loud"
                        break
                    if isinstance(s, (cst.Return, cst.Continue, cst.Break)):
                        out["use"] = "exit-silent"
                        break
        if fallback:
            out["fallback"] = fallback
        return out

    def _add(self, node, name: str, form: str, fallback: Optional[str] = None, default_node=None, extra: Optional[dict] = None) -> None:
        shape = self._shape(node, fallback)
        value = self._value_of(default_node) if default_node is not None and shape.get("fallback") == "value" else None
        if value is not None:
            shape["default"] = value
        self.reads.append({"name": name, "line": self._line(node), "form": form, **(extra or {}), **shape})

    @staticmethod
    def _value_of(node) -> Optional[str]:
        """2026-10-23 - a literal default's own value (`getenv("HOST", "0.0.0.0")`):
        what the code runs with when nothing sets the variable
        (src/shared/bindings.ts). A computed default is not a value."""
        if isinstance(node, cst.SimpleString):
            v = node.evaluated_value
            return v[:120] if isinstance(v, str) and v else None
        if isinstance(node, (cst.Integer, cst.Float)):
            return node.value
        return None
