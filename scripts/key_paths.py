"""KEY PATHS ON NAMES (2026-10-30, a field review's §8 D: "the parser's part is
language semantics: key paths on subscripts and `get` calls").

A subscript is not a call, so no IR node carries `rec["employer"]["ref"]`;
the accesses ride the IR root as `keyAccess: [{name, path, op, line}]`, the
way `envReads` does. Read off the tree alone, nothing resolved:

  read   rec["k"], rec.get("k"), rec["a"]["b"], rec.get("a", {}).get("b"),
         rec["items"][0]["sku"] (an index that is not a literal string is `[]`)
  write  rec["k"] = v, rec["k"] += v, del rec["k"], rec.setdefault("k", v),
         rec.update({"k": v}), rec["k"].append(v) (a mutating method on it)

`name` is the base: a plain name or `self.<attr>`. Which collection a name
holds is decided later, from the IR (src/server/data_code.ts); a line places
an access in its function. At most MAX_ACCESSES a file.
"""

from typing import List, Optional, Tuple

import libcst as cst
import libcst.metadata as meta

MAX_ACCESSES = 2000
MUTATORS = {"append", "extend", "insert", "add", "update", "pop", "remove", "clear", "discard", "setdefault", "sort"}


def _key(slice_el) -> Optional[str]:
    """A literal string index's text, `[]` for any other index."""
    s = slice_el.slice
    if isinstance(s, cst.Index):
        v = s.value
        if isinstance(v, cst.SimpleString):
            ev = v.evaluated_value
            return ev if isinstance(ev, str) else None
        return "[]"
    return "[]"


class KeyPathCollector(cst.CSTVisitor):
    METADATA_DEPENDENCIES = (meta.PositionProvider, meta.ParentNodeProvider)

    def __init__(self, module: cst.Module):
        self._module = module
        self.accesses: List[dict] = []
        self._seen = set()

    def _line(self, node) -> int:
        try:
            return self.get_metadata(meta.PositionProvider, node).start.line
        except KeyError:
            return 0

    def _parent(self, node):
        try:
            return self.get_metadata(meta.ParentNodeProvider, node)
        except KeyError:
            return None

    @staticmethod
    def _base(node) -> Optional[str]:
        if isinstance(node, cst.Name):
            return node.value
        if isinstance(node, cst.Attribute) and isinstance(node.value, cst.Name) and node.value.value == "self":
            return f"self.{node.attr.value}"
        return None

    def _chain(self, node) -> Optional[Tuple[str, List[str]]]:
        """(base, keys) for a subscript / `.get("k")` chain ending at `node`."""
        keys: List[str] = []
        cur = node
        while True:
            if isinstance(cur, cst.Subscript) and len(cur.slice) == 1:
                k = _key(cur.slice[0])
                if k is None:
                    return None
                keys.append(k)
                cur = cur.value
            elif (isinstance(cur, cst.Call) and isinstance(cur.func, cst.Attribute) and cur.func.attr.value == "get"
                  and cur.args and isinstance(cur.args[0].value, cst.SimpleString)
                  and isinstance(cur.args[0].value.evaluated_value, str)):
                keys.append(cur.args[0].value.evaluated_value)
                cur = cur.func.value
            else:
                break
        base = self._base(cur)
        if not base or not keys:
            return None
        return base, list(reversed(keys))

    def _add(self, base: str, keys: List[str], op: str, node) -> None:
        if len(self.accesses) >= MAX_ACCESSES or keys == ["[]"]:
            return
        path = ".".join(keys).replace(".[]", "[]")
        rec = (base, path, op, self._line(node))
        if rec in self._seen:
            return
        self._seen.add(rec)
        self.accesses.append({"name": base, "path": path, "op": op, "line": rec[3]})

    def _outermost(self, node):
        """The longest chain this node is part of: `rec["a"]` inside `rec["a"]["b"]` is not its own read."""
        cur = node
        while True:
            p = self._parent(cur)
            if isinstance(p, cst.Subscript) and p.value is cur:
                cur = p
            elif isinstance(p, cst.Attribute) and p.value is cur and p.attr.value == "get":
                gp = self._parent(p)
                if isinstance(gp, cst.Call) and gp.func is p and gp.args and isinstance(gp.args[0].value, cst.SimpleString):
                    cur = gp
                else:
                    return cur
            else:
                return cur

    def _visit_access(self, node) -> None:
        if self._outermost(node) is not node:
            return
        chain = self._chain(node)
        if not chain:
            return
        base, keys = chain
        p = self._parent(node)
        if isinstance(p, cst.AssignTarget) or (isinstance(p, (cst.AugAssign, cst.AnnAssign)) and p.target is node) \
                or (isinstance(p, cst.Del)) or isinstance(self._parent(p), cst.Del):
            self._add(base, keys, "write", node)
            return
        # a mutating method called on the value: `rec["tags"].append(x)`
        if isinstance(p, cst.Attribute) and p.value is node and p.attr.value in MUTATORS:
            gp = self._parent(p)
            if isinstance(gp, cst.Call) and gp.func is p:
                self._add(base, keys, "write", node)
                return
        self._add(base, keys, "read", node)

    def visit_Subscript(self, node: cst.Subscript) -> None:
        self._visit_access(node)

    def visit_Call(self, node: cst.Call) -> None:
        f = node.func
        if not isinstance(f, cst.Attribute):
            return
        meth = f.attr.value
        if meth == "get":
            self._visit_access(node)
            return
        base = self._base(f.value)
        if not base:
            return
        # rec.setdefault("k", v) / rec.update({"k": v, ...}) write those keys
        if meth == "setdefault" and node.args and isinstance(node.args[0].value, cst.SimpleString) and isinstance(node.args[0].value.evaluated_value, str):
            self._add(base, [node.args[0].value.evaluated_value], "write", node)
        elif meth == "update" and node.args and isinstance(node.args[0].value, cst.Dict):
            for el in node.args[0].value.elements:
                if isinstance(el, cst.DictElement) and isinstance(el.key, cst.SimpleString) and isinstance(el.key.evaluated_value, str):
                    self._add(base, [el.key.evaluated_value], "write", node)


def collect_key_access(wrapper: meta.MetadataWrapper, module: cst.Module) -> List[dict]:
    c = KeyPathCollector(module)
    wrapper.visit(c)
    return c.accesses
