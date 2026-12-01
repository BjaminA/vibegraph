"""RE-EXPORTS (2026-10-29/30, split out of cross_file_link.py).

A package split into modules often keeps its old import paths working through
shims: `from pkg.io.store import main` re-imported, `from pkg.io import *`,
or `globals().update(vars(_impl))` over the modules it was split into. Every
call through one used to land on a module that defines nothing. A name a
module binds by import is an attribute of that module; these resolve it to
the symbol that defines it.
"""

from typing import Dict, Optional, Tuple

# "<modulePath>:<name>" / "<modulePath>:<class>.<method>" (cross_file_link.py)
QualifiedPath = str


def _through_reexports(
    qualified: Optional[str],
    project_symbols: Dict[QualifiedPath, Tuple[str, str]],
    reexports: Dict[str, str],
) -> Optional[str]:
    """A qualified name resolved to the symbol that defines it: itself, the
    definition a module re-exports under it, or the submodule form of either."""
    if not qualified:
        return None
    if qualified in project_symbols:
        return qualified
    if qualified in reexports:
        return reexports[qualified]
    sub = _submodule_form(qualified, {**project_symbols, **{k: project_symbols[v] for k, v in reexports.items() if v in project_symbols}})
    return reexports.get(sub, sub) if sub else None


def _submodule_form(
    qualified: Optional[str],
    project_symbols: Dict[QualifiedPath, Tuple[str, str]],
) -> Optional[str]:
    """``"pkg:mod.fn"`` -> ``"pkg.mod:fn"`` when that is a project symbol, else
    None. Only the two-part form: a from-imported module plus one attribute."""
    if not qualified or ":" not in qualified:
        return None
    module, rest = qualified.split(":", 1)
    parts = rest.split(".")
    if len(parts) != 2:
        return None
    candidate = f"{module}.{parts[0]}:{parts[1]}"
    return candidate if candidate in project_symbols else None


def build_reexports(
    files: Dict[str, dict],
    module_paths: Dict[str, str],
    import_maps: Dict[str, Dict[str, str]],
    project_symbols: Dict[QualifiedPath, Tuple[str, str]],
) -> Dict[str, str]:
    """Every name a module binds by import is an attribute of that module
    (2026-10-29, a field review: shims that keep old import paths working,
    `from pkg.io import store as _impl` then `globals().update(vars(_impl))`
    or an explicit `from pkg.io.store import main`, made every call
    through them land on a module that defines nothing). Returns
    {"<module>:<name>": "<defining module>:<name>"}, to a fixed point, so a
    shim of a shim resolves; a name the module defines itself is never
    aliased over."""
    out: Dict[str, str] = {}
    for _ in range(6):
        changed = False
        for fp, ir in files.items():
            mod = module_paths.get(fp)
            if not mod:
                continue
            for name, target in import_maps.get(fp, {}).items():
                if name == "*" or ":" not in target:
                    continue
                key = f"{mod}:{name}"
                if key in project_symbols:
                    continue
                resolved = target if target in project_symbols else out.get(target) or _submodule_form(target, project_symbols)
                if resolved and resolved != key and out.get(key) != resolved:
                    out[key] = resolved
                    changed = True
        if not changed:
            break
    return out
