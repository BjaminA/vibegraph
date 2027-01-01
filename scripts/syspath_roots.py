"""SYS.PATH ROOTS (2026-10-29/30, split out of cross_file_link.py).

A command that runs from its own folder often puts another one on the search
path itself (`sys.path.insert(0, str(Path(__file__).parent.parent / "src"))`)
and then imports the package by the name it has there. The linker reads those
edits, so `import shimpkg.compat` resolves to `src.shimpkg.compat` when no
module answers it as spelled and exactly one root does; and it stamps the
answer on the import node (`resolvedModules`) so every reader of imports
takes the linker's answer instead of finding a third-party name. The search
path is the process's, so a root one file adds is tried for every file,
after its own.

2026-11-03 (a field review on a Python research platform: 254 of 443 files
edit sys.path, and 607 uses stayed unlinked). The evaluator read only
top-level calls and four spellings. It now reads, literals only and never
by running anything:
  - an edit at ANY depth (inside `if`, `try`, a function: 95 of 305 there);
  - `.parents[k]` (it was read as one `.parent`), a bound name with steps
    (`HERE.parent / "x"`, `REPO / "a" / "b"`), `os.path.join`, a list
    (`sys.path[:0] = [...]`, `sys.path.extend([...])`), `site.addsitedir`,
    and a loop over paths (`for p in (A, B): sys.path.insert(0, str(p))`);
  - a constant another module defines (`CM.REPO`, `from _paths import
    REPO`), on a second pass once the import maps exist;
  - a root OUTSIDE the project (an absolute path, or `..` past the root):
    kept as an out-of-tree root, so a module only it can answer is said to
    live there instead of being called a third-party package.
What is not read: an environment variable, a value computed at run time,
an absolute path that happens to be inside the project (said as outside).
The expressions themselves are read by syspath_eval.py.
"""

import fnmatch
import re
import sys
from typing import Dict, List, Optional, Set, Tuple

from syspath_eval import Ctx, _elements, evaluate

_INSERTS = {"sys.path.insert", "sys.path.append"}
_LISTS = {"sys.path.extend"}
_SITEDIR = {"site.addsitedir"}
_SLICES = {"sys.path[:0]", "sys.path[0:0]"}
_SCOPES = {"function_def"}
_BLOCKS = {"if_stmt", "try_stmt", "for_loop", "while_loop", "with_stmt", "except_clause", "finally_clause"}


def _scope_of(node: dict, by_id: Dict[str, dict]) -> Tuple[Optional[str], str]:
    """(the function a node sits in, or None; and when it runs: module /
    conditional / function)."""
    when, cur = "module", by_id.get(node.get("parentId") or "")
    scope = None
    while cur is not None:
        if cur.get("type") in _SCOPES and scope is None:
            scope = cur["id"]
            when = "function"
        elif cur.get("type") in _BLOCKS and when == "module":
            when = "conditional"
        cur = by_id.get(cur.get("parentId") or "")
    return scope, when


def _bindings(ir: dict, by_id: Dict[str, dict]) -> Dict[Optional[str], Dict[str, List[str]]]:
    """Per scope (a function id, or None for the module), name → the texts
    it is assigned."""
    out: Dict[Optional[str], Dict[str, List[str]]] = {}
    for n in ir.get("nodes", []):
        if n.get("type") != "assignment" or not n.get("name") or n.get("name") == "?":
            continue
        text = n.get("preview") or " ".join(n.get("args") or [])
        if not text:
            continue
        scope, _ = _scope_of(n, by_id)
        out.setdefault(scope, {}).setdefault(n["name"], []).append(text)
    return out


def file_ctx(ir: dict, file_path: str, scope: Optional[str], consts: Optional["Consts"] = None,
             by_id: Optional[Dict[str, dict]] = None, binds=None) -> Ctx:
    """How names read in one scope of one file."""
    by_id = by_id if by_id is not None else {n["id"]: n for n in ir.get("nodes", [])}
    binds = binds if binds is not None else _bindings(ir, by_id)
    file_dir = [p for p in file_path.replace("\\", "/").split("/")[:-1] if p]
    module_ctx: List[Ctx] = []

    def bound(name: str) -> Optional[Tuple[str, Ctx]]:
        for sc in ([scope, None] if scope is not None else [None]):
            texts = binds.get(sc, {}).get(name)
            if texts:
                # flow-insensitive: a name bound to different values is not read
                if len(set(texts)) != 1:
                    return None
                return texts[0], (module_ctx[0] if sc is None and scope is not None else ctx)
        return consts.imported(file_path, name) if consts else None

    def attr(alias: str, name: str) -> Optional[Tuple[str, Ctx]]:
        return consts.attribute(file_path, alias, name) if consts else None

    ctx = Ctx(file_dir, bound, attr)
    module_ctx.append(ctx if scope is None else file_ctx(ir, file_path, None, consts, by_id, binds))
    return ctx


def syspath_edits(ir: dict, file_path: str, consts: Optional["Consts"] = None, root_abs: Optional[str] = None) -> List[dict]:
    """Every sys.path edit in a file: {line, when, expr, root (dotted, "" the
    project root) | outside (a path out of the project) | neither}. An
    absolute path under `root_abs` (the project's own folder, when the caller
    says it) is inside."""
    root_parts = [p for p in (root_abs or "").replace("\\", "/").split("/") if p] if root_abs and root_abs.startswith("/") else None
    by_id = {n["id"]: n for n in ir.get("nodes", [])}
    binds = _bindings(ir, by_id)
    out: List[dict] = []
    for n in ir.get("nodes", []):
        fn = n.get("funcName") or ""
        exprs: Optional[List[str]] = None
        if n.get("type") == "call" and fn in _INSERTS and n.get("args"):
            exprs = [n["args"][-1]]
        elif n.get("type") == "call" and fn in _SITEDIR and n.get("args"):
            exprs = [n["args"][0]]
        elif n.get("type") == "call" and fn in _LISTS and n.get("args"):
            exprs = _elements(n["args"][0]) or [n["args"][0]]
        elif n.get("type") == "assignment" and (n.get("targetText") or "").replace(" ", "") in _SLICES:
            exprs = _elements(n.get("preview") or "") or [n.get("preview") or ""]
        if not exprs:
            continue
        scope, when = _scope_of(n, by_id)
        ctx = file_ctx(ir, file_path, scope, consts, by_id, binds)
        for e in exprs:
            for x in _loop_values(e, n, by_id):
                loc = evaluate(x, ctx)
                if loc and loc["kind"] == "abs" and root_parts is not None and list(loc["parts"])[:len(root_parts)] == root_parts:  # type: ignore[arg-type]
                    loc = {"kind": "in", "parts": list(loc["parts"])[len(root_parts):], "up": 0}  # type: ignore[arg-type]
                rec = {"line": n.get("line"), "when": when, "expr": x}
                if loc and not loc.get("isfile"):
                    if loc["kind"] == "in" and not loc.get("up"):
                        rec["root"] = ".".join(loc["parts"])  # type: ignore[arg-type]
                    elif loc["kind"] == "in":
                        rec["outside"] = "/".join([".."] * int(loc["up"]) + list(loc["parts"]))  # type: ignore[arg-type]
                    else:
                        rec["outside"] = "/" + "/".join(loc["parts"])  # type: ignore[arg-type]
                out.append(rec)
    return out


def _loop_values(expr: str, node: dict, by_id: Dict[str, dict]) -> List[str]:
    """`str(p)` inside `for p in (A, B):` is each of A and B."""
    m = re.fullmatch(r"\s*(?:str\(|os\.fspath\()?\s*([A-Za-z_]\w*)\s*\)?\s*", expr)
    if not m:
        return [expr]
    cur = by_id.get(node.get("parentId") or "")
    while cur is not None:
        if cur.get("type") == "for_loop" and cur.get("target") == m.group(1):
            items = _elements(cur.get("iterName") or "")
            return items if items else [expr]
        cur = by_id.get(cur.get("parentId") or "")
    return [expr]


def syspath_roots(ir: dict, file_path: str, consts: Optional["Consts"] = None, root_abs: Optional[str] = None) -> List[str]:
    """The dotted package prefixes a file's own `sys.path` edits put on the
    search path ("" is the project root)."""
    return [e["root"] for e in syspath_edits(ir, file_path, consts, root_abs) if "root" in e]


# ───────────────────────────────────── constants across files ───────

class Consts:
    """Another module's constant, read through the import maps (the second
    pass: `import _common as CM` then `CM.REPO`, `from _paths import REPO`)."""

    def __init__(self, files: Dict[str, dict], module_paths: Dict[str, str], import_maps: Dict[str, Dict[str, str]]):
        self.files, self.import_maps = files, import_maps
        self.by_module = {m: fp for fp, m in module_paths.items() if m}

    def _module_const(self, module: str, name: str) -> Optional[Tuple[str, Ctx]]:
        fp = self.by_module.get(module)
        if fp is None:
            return None
        ctx = file_ctx(self.files[fp], fp, None, self)
        return ctx.bound(name) if fp else None

    def imported(self, file_path: str, name: str) -> Optional[Tuple[str, Ctx]]:
        target = self.import_maps.get(file_path, {}).get(name, "")
        module, sep, sym = target.partition(":")
        return self._module_const(module, sym) if sep and sym else None

    def attribute(self, file_path: str, alias: str, name: str) -> Optional[Tuple[str, Ctx]]:
        target = self.import_maps.get(file_path, {}).get(alias, "")
        if not target:
            return None
        module = target.replace(":", ".")
        return self._module_const(module, name)


# ─────────────────────────────────────────────── resolution ─────────

class ProjectModules(set):
    """The project's module paths, with every package above one worked out
    once. Asking "does any module start with this name" by scanning them all
    took 17 of the 19 s this repository's Python files need to link
    (2026-12-29): the question is asked for every import of every file."""

    def __init__(self, modules=()):
        super().__init__(modules)
        self.known = set(self) | {p[:i] for p in self for i, c in enumerate(p) if c == "."}


def _is_project(m: str, project_modules: Set[str]) -> bool:
    """Is this a project module, or a package that holds one?"""
    known = getattr(project_modules, "known", None)
    if known is not None:
        return m in known
    return m in project_modules or any(p.startswith(m + ".") for p in project_modules)


def syspath_module(module: str, tiers: List[List[str]], project_modules: Set[str], file_module: str = "") -> Optional[str]:
    """The project module a spelled module is under a sys.path root, when no
    project module answers it as spelled: the first tier of roots where any
    root answers decides, and only when exactly one does. 2026-11-03: when
    several roots answer (`pairs` is a package under `analysis/` and a module
    under `analysis/deep/`), those that hold the importing file are
    the ones its process can have added; one of those decides."""
    if not module or _is_project(module.split(".", 1)[0], project_modules):
        return None
    for roots in tiers:
        hits = {(r, f"{r}.{module}" if r else module) for r in roots}
        hits = {(r, h) for r, h in hits if _is_project(h, project_modules)}
        if len(hits) > 1 and file_module:
            hits = {(r, h) for r, h in hits if not r or file_module.startswith(r + ".")}
        if hits:
            return next(iter(hits))[1] if len(hits) == 1 else None
    return None


def sibling_module(module: str, file_module: str, project_modules: Set[str]) -> Optional[str]:
    """Python's script-directory rule (cross_file_link.resolve_script_dir_siblings):
    a bare module a script imports names its sibling when only that answers."""
    pkg = file_module.rsplit(".", 1)[0] if "." in file_module else ""
    if not pkg or not module or _is_project(module.split(".", 1)[0], project_modules):
        return None
    sibling = f"{pkg}.{module}"
    return sibling if _is_project(sibling, project_modules) else None


def resolve_spelled(module: str, file_module: str, tiers: List[List[str]], project_modules: Set[str]) -> Optional[str]:
    """THE answer to "which project module does this spelled module mean",
    when the spelling alone does not say: the script's folder first, then the
    roots sys.path edits add. The import map and the stamp both ask this."""
    return sibling_module(module, file_module, project_modules) or syspath_module(module, tiers, project_modules, file_module)


def _dotted(d: str) -> str:
    return ".".join(p for p in d.replace("\\", "/").split("/") if p and p != ".")


def _serves(entry: dict, fp: str) -> bool:
    """Does an extra root (from configuration or a person) apply to this file?
    Every file, unless it names the files it serves."""
    globs = entry.get("files")
    return not globs or any(fnmatch.fnmatch(fp, g) or fp.startswith(g.rstrip("/") + "/") for g in globs)


def syspath_tiers(files: Dict[str, dict], consts: Optional[Consts] = None, root_abs: Optional[str] = None,
                  extra: Optional[List[dict]] = None) -> Dict[str, List[List[str]]]:
    """Per file, the roots to try: its own sys.path edits first (and an extra
    root that names the file), then those of every file and the extra roots
    that serve every file (the search path is the process's, so a root the
    command adds is where the package's own absolute imports are found too).
    2026-11-03: `extra` is what the configuration and agreed import roots say
    (src/server/import_roots.ts pythonRootInputs)."""
    extra = extra or []
    own = {fp: syspath_roots(ir, fp, consts, root_abs) + [_dotted(e["dir"]) for e in extra if e.get("files") and _serves(e, fp)]
           for fp, ir in files.items()}
    every = sorted({r for rs in own.values() for r in rs} | {_dotted(e["dir"]) for e in extra if not e.get("files")})
    return {fp: [rs, [r for r in every if r not in rs]] if every else [] for fp, rs in own.items()}


def outside_roots(files: Dict[str, dict], consts: Optional[Consts] = None, root_abs: Optional[str] = None,
                  declared: Optional[List[dict]] = None) -> Dict[str, List[dict]]:
    """Per file, the folders outside the project on its search path: its own
    edits add them for any module; a declared one (an agreed import root)
    serves the files and modules it names."""
    out: Dict[str, List[dict]] = {}
    for fp, ir in files.items():
        rs = [{"dir": d, "modules": None} for d in sorted({e["outside"] for e in syspath_edits(ir, fp, consts, root_abs) if "outside" in e})]
        rs += [{"dir": e["dir"], "modules": e.get("modules")} for e in (declared or []) if _serves(e, fp)]
        if rs:
            out[fp] = rs
    return out


def resolve_syspath_roots(import_map: Dict[str, str], tiers: List[List[str]], project_modules: Set[str],
                          file_module: str = "") -> Dict[str, str]:
    """A target no project module answers, resolved under a root on
    sys.path, when one module there answers it."""
    if not tiers:
        return import_map
    out: Dict[str, str] = {}
    for alias, target in import_map.items():
        module, sep, sym = target.partition(":")
        hit = syspath_module(module, tiers, project_modules, file_module)
        out[alias] = f"{hit}{sep}{sym}" if hit else target
    return out


_STDLIB = set(getattr(sys, "stdlib_module_names", ()))


def stamp_resolved_modules(ir: dict, tiers: List[List[str]], project_modules: Set[str],
                           file_module: str = "", outside: Optional[List[dict]] = None) -> List[dict]:
    """The file's nodes, each import naming a module the spelling alone does
    not find carrying `resolvedModules` {spelled: project module}: a sibling
    of a script, or a module under a sys.path root. One that no project
    module answers, in a file whose own edits put a folder OUTSIDE the
    project on sys.path, carries `outOfTree` {spelled: that folder}: it may
    live there (a reader with a table of packages decides; the standard
    library never does)."""
    out: List[dict] = []
    for n in ir.get("nodes", []):
        if n.get("type") not in ("import", "import_from"):
            out.append(n)
            continue
        n = {k: v for k, v in n.items() if k not in ("resolvedModules", "outOfTree")}
        if n["type"] == "import_from":
            spelled = [] if (n.get("module") or "").startswith(".") or not n.get("module") else [n["module"]]
        else:
            spelled = [str(x).split(" as ")[0].strip() for x in n.get("names") or []]
        found: Dict[str, str] = {}
        away: Dict[str, str] = {}
        for m in spelled:
            hit = resolve_spelled(m, file_module, tiers, project_modules)
            if hit:
                found[m] = hit
            elif outside and not _is_project(m.split(".", 1)[0], project_modules) and m.split(".", 1)[0] not in _STDLIB:
                top = m.split(".", 1)[0]
                dirs = [o["dir"] for o in outside if o.get("modules") is None or top in o["modules"]]
                if dirs:
                    away[m] = " | ".join(dirs)
        if found:
            n["resolvedModules"] = found
        if away:
            n["outOfTree"] = away
        out.append(n)
    return out
