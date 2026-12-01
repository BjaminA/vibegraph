"""WHICH NAMES ARE A PUBLIC API (2026-10-30).

A field review found 437 `public_api` entry points beside 56 places a program
starts: any module-level definition another file referenced was seeded, so a
private helper and a function only tests import each got a thread of its own,
diluting routing and every count. A public API entry is now a PUBLIC name (no
leading `_`, listed in `__all__` when the module has one) that a file other
than a test references. One a program already reaches keeps its entry (rules
and skills are scoped by entry id) and is set apart where routing and counts
read it (src/shared/entry_roles.ts).
"""

import re
from typing import Optional, Set


def module_all(ir: dict) -> Optional[Set[str]]:
    """The names a module's `__all__` lists, when the IR kept the literal whole;
    None when there is no `__all__` or its text was cut."""
    for n in ir.get("nodes", []):
        if n.get("type") != "assignment" or n.get("name") != "__all__" or n.get("parentId") is not None:
            continue
        text = (n.get("preview") or "").strip()
        if not text.endswith(("]", ")")):
            return None
        return set(re.findall(r"""["']([A-Za-z_]\w*)["']""", text))
    return None


def is_public(name: str, listed: Optional[Set[str]]) -> bool:
    return not name.startswith("_") and (listed is None or name in listed)
