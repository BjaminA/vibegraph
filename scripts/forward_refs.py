"""Same-file references to a function or class defined further down the file.

A function body runs after its module has been read, so a call in it may name
a def written below it. GraphBuilder (parse_cst.py) reads top to bottom and
links a call only to what it has already seen. This step runs once, after the
whole file is read, and ADDS the missing `reference` edges. It never removes or
changes an edge that is there.

An edge is added only where the file leaves one possible answer:

  * the name is bound once at module level, by a def or class written directly
    in the module body. A second binding of any kind, a `del`, a `global` in a
    function that binds the name, or a star import after the def: no edge;
  * no scope between the call and the module binds the name (parameter, local,
    nested def, comprehension target, lambda parameter). A class scope hides a
    name only from code written directly in the class body;
  * the call is inside a function body. At module level, in a class body, a
    decorator, a default argument or a base class, code runs in order, so a def
    below is not there yet. An annotation is never followed: it may not run.

Limit: a name set by text or through `globals()` / `exec` is not seen, as it is
not for a def above the call.
"""
from typing import Dict, List, Optional, Set, Tuple

import libcst as cst
import libcst.metadata as meta

COMPREHENSIONS = (cst.ListComp, cst.SetComp, cst.DictComp, cst.GeneratorExp)
VALUE_STATEMENTS = (cst.Assign, cst.AnnAssign, cst.AugAssign, cst.Return)
Pos = Tuple[int, int, int, int]


class Scope:
    """One Python scope. `late`: its code runs inside a function body."""

    __slots__ = ("kind", "parent", "late", "names", "global_names")

    def __init__(self, kind: str, parent: Optional["Scope"], late: bool) -> None:
        self.kind = kind  # module | class | function | comprehension
        self.parent = parent
        self.late = late
        self.names: Set[str] = set()
        self.global_names: Set[str] = set()


class ScopeWalk:
    """Every module-level binding and every call that runs in a function body."""

    def __init__(self, module: cst.Module) -> None:
        self.module_scope = Scope("module", None, False)
        self.scopes: List[Scope] = []
        # name -> [(order, the def or class when it is directly in the module body)]
        self.bindings: Dict[str, List[Tuple[int, Optional[cst.CSTNode]]]] = {}
        self.last_star = -1
        self.calls: List[Tuple[cst.Call, str, Scope]] = []
        # a call that is a statement's whole value -> that statement, whose node carries it
        self.statement_of: Dict[int, cst.CSTNode] = {}
        self._order = 0
        self._annotation_depth = 0
        self._top = {id(s) for s in module.body}
        for statement in module.body:
            self.walk(statement, self.module_scope)
        for scope in self.scopes:
            for name in scope.names & scope.global_names:
                self._bind_module(name, None)

    # bindings

    def _bind_module(self, name: str, node: Optional[cst.CSTNode]) -> None:
        self._order += 1
        self.bindings.setdefault(name, []).append((self._order, node))

    def bind(self, scope: Scope, name: str, node: Optional[cst.CSTNode] = None) -> None:
        if scope.kind == "module":
            self._bind_module(name, node if id(node) in self._top else None)
        else:
            scope.names.add(name)

    def bind_target(self, scope: Scope, target: cst.CSTNode) -> None:
        if isinstance(target, cst.Name):
            self.bind(scope, target.value)
        elif isinstance(target, (cst.Tuple, cst.List)):
            for element in target.elements:
                self.bind_target(scope, element.value)
        elif isinstance(target, cst.StarredElement):
            self.bind_target(scope, target.value)
        # an attribute or a subscript binds no name

    def new_scope(self, kind: str, parent: Scope, late: bool) -> Scope:
        scope = Scope(kind, parent, late)
        self.scopes.append(scope)
        return scope

    # the walk

    def walk(self, node: Optional[cst.CSTNode], scope: Scope) -> None:
        if node is None:
            return
        if isinstance(node, cst.FunctionDef):
            return self._function(node, scope)
        if isinstance(node, cst.ClassDef):
            return self._class(node, scope)
        if isinstance(node, cst.Lambda):
            inner = self.new_scope("function", scope, scope.late)
            self._parameters(node.params, scope, scope, inner)
            return self.walk(node.body, inner)
        if isinstance(node, COMPREHENSIONS):
            return self._comprehension(node, scope)
        if isinstance(node, cst.Annotation):
            self._annotation_depth += 1
            self.walk(node.annotation, scope)
            self._annotation_depth -= 1
            return
        if isinstance(node, (cst.Import, cst.ImportFrom)):
            return self._import(node, scope)
        if isinstance(node, (cst.Global, cst.Nonlocal)):
            if isinstance(node, cst.Global):
                scope.global_names.update(item.name.value for item in node.names)
            return

        if isinstance(node, cst.Assign):
            for target in node.targets:
                self.bind_target(scope, target.target)
        elif isinstance(node, cst.AnnAssign):
            # `x: int` alone binds nothing at module level, and makes x local in a function
            if node.value is not None or scope.kind != "module":
                self.bind_target(scope, node.target)
        elif isinstance(node, (cst.AugAssign, cst.For, cst.Del)):
            # `del x` makes x local to a function, and unbinds it in a module
            self.bind_target(scope, node.target)
        elif isinstance(node, cst.AsName):  # with ... as x, except ... as x
            self.bind_target(scope, node.name)
        elif isinstance(node, cst.NamedExpr):
            holder = scope
            while holder.kind == "comprehension" and holder.parent is not None:
                holder = holder.parent
            self.bind_target(holder, node.target)
        elif isinstance(node, (cst.MatchAs, cst.MatchStar)):
            if node.name is not None:
                self.bind_target(scope, node.name)
        elif isinstance(node, cst.MatchMapping):
            if node.rest is not None:
                self.bind_target(scope, node.rest)
        elif isinstance(node, cst.TypeAlias):
            self.bind_target(scope, node.name)
            self._annotation_depth += 1  # its value runs only when asked for
            self.walk(node.value, scope)
            self._annotation_depth -= 1
            return

        if isinstance(node, VALUE_STATEMENTS) and isinstance(node.value, cst.Call):
            self.statement_of[id(node.value)] = node
        elif isinstance(node, cst.Raise) and isinstance(node.exc, cst.Call):
            self.statement_of[id(node.exc)] = node
        if isinstance(node, cst.Call) and scope.late and not self._annotation_depth:
            head = node.func
            while isinstance(head, cst.Attribute):
                head = head.value
            if isinstance(head, cst.Name):
                self.calls.append((node, head.value, scope))
        for child in node.children:
            self.walk(child, scope)

    def _type_parameters(self, node: cst.CSTNode, scope: Scope) -> Scope:
        """`def f[T]()` / `class C[T]`: T is seen by the whole def or class."""
        if node.type_parameters is None:
            return scope
        inner = self.new_scope("function", scope, scope.late)
        for parameter in node.type_parameters.params:
            self.bind_target(inner, parameter.param.name)
        return inner

    def _parameters(self, params: cst.Parameters, scope: Scope, annotations: Scope, inner: Scope) -> None:
        every = [*params.posonly_params, *params.params, *params.kwonly_params]
        every += [p for p in (params.star_arg, params.star_kwarg) if isinstance(p, cst.Param)]
        for parameter in every:
            self.bind(inner, parameter.name.value)
            self.walk(parameter.default, scope)
            self.walk(parameter.annotation, annotations)

    def _function(self, node: cst.FunctionDef, scope: Scope) -> None:
        self.bind(scope, node.name.value, node)
        for decorator in node.decorators:
            self.walk(decorator, scope)
        typed = self._type_parameters(node, scope)
        inner = self.new_scope("function", typed, True)
        self._parameters(node.params, scope, typed, inner)
        self.walk(node.returns, typed)
        self.walk(node.body, inner)

    def _class(self, node: cst.ClassDef, scope: Scope) -> None:
        self.bind(scope, node.name.value, node)
        for decorator in node.decorators:
            self.walk(decorator, scope)
        typed = self._type_parameters(node, scope)
        for argument in [*node.bases, *node.keywords]:
            self.walk(argument, typed)
        self.walk(node.body, self.new_scope("class", typed, scope.late))

    def _comprehension(self, node: cst.CSTNode, scope: Scope) -> None:
        inner = self.new_scope("comprehension", scope, scope.late)
        clause = node.for_in
        self.walk(clause.iter, scope)  # the first iterable is read outside
        while clause is not None:
            self.bind_target(inner, clause.target)
            self.walk(clause.target, inner)
            if clause is not node.for_in:
                self.walk(clause.iter, inner)
            for condition in clause.ifs:
                self.walk(condition, inner)
            clause = clause.inner_for_in
        for part in ((node.key, node.value) if isinstance(node, cst.DictComp) else (node.elt,)):
            self.walk(part, inner)

    def _import(self, node: cst.CSTNode, scope: Scope) -> None:
        if isinstance(node.names, cst.ImportStar):
            self._order += 1
            self.last_star = self._order
            return
        for alias in node.names:
            self.bind(scope, alias.evaluated_alias or alias.evaluated_name.split(".")[0])

    # the answer

    def only_def(self, name: str) -> Optional[cst.CSTNode]:
        """The one def or class the module's `name` can be, or None."""
        found = self.bindings.get(name, [])
        if len(found) != 1:
            return None
        order, node = found[0]
        return node if order > self.last_star else None

    @staticmethod
    def reaches_module(name: str, scope: Scope) -> bool:
        """Nothing between the call and the module binds the name."""
        private = name.startswith("__") and not name.endswith("__")
        at: Optional[Scope] = scope
        while at is not None and at.kind != "module":
            if at.kind == "class" and private:
                return False  # Python renames `__x` in a class to `_Class__x`
            at = at.parent
        at = scope
        while at is not None and at.kind != "module":
            if name in at.global_names:
                return True
            if name in at.names and (at.kind != "class" or at is scope):
                return False
            at = at.parent
        return True


def _head(node: dict) -> str:
    callee = node.get("funcName") if node.get("type") == "call" else node.get("callTarget")
    return callee.split(".")[0] if isinstance(callee, str) else ""


def link_forward_references(wrapper: meta.MetadataWrapper, nodes: List[dict], edges: List[dict]) -> List[dict]:
    """`edges`, with one added per call only this step can link, in node order."""
    linked = {e["source"] for e in edges if e.get("type") == "reference" and not e.get("targetFile")}
    defs = {n["name"] for n in nodes if n.get("type") in ("function_def", "class_def") and not n.get("parentId")}
    waiting = [n for n in nodes if n["id"] not in linked and _head(n) in defs]
    if not waiting:
        return edges  # most files: the walk below is not needed

    walk = ScopeWalk(wrapper.module)
    positions = wrapper.resolve(meta.PositionProvider)

    def at(node: cst.CSTNode) -> Pos:
        span = positions[node]
        return (span.start.line, span.start.column, span.end.line, span.end.column)

    def placed(node: dict) -> Pos:
        return (node["line"], node["col"], node["endLine"], node["endCol"])

    # a `with` item is an assignment node at the call's own position, so both are kept
    calls: Dict[Pos, Tuple[str, Scope]] = {}
    for call, name, scope in walk.calls:
        calls[at(call)] = (name, scope)
        if id(call) in walk.statement_of:
            calls[at(walk.statement_of[id(call)])] = (name, scope)
    def_ids = {placed(n): n["id"] for n in nodes if n.get("type") in ("function_def", "class_def")}

    added = []
    for node in waiting:
        name, scope = calls.get(placed(node), ("", None))
        if scope is None or name != _head(node) or not walk.reaches_module(name, scope):
            continue
        definition = walk.only_def(name)
        target = def_ids.get(at(definition)) if definition is not None else None
        if target is not None:
            added.append({"source": node["id"], "target": target, "type": "reference"})
    return edges + added
