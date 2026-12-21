#!/usr/bin/env python3
"""Probe the analyzed project's third-party imports for importability.

NEXT-ACTIONS §2 (project-env awareness): the runtime uses its own
repo-root `.pydeps` as PYTHONPATH for every subprocess, so an analyzed
project's dependencies must be importable from there for external-call
resolution (and any return-annotation walk into third-party types) to
work. Nothing used to notice the gap — flask had to be hand-installed
and the only symptom was silently-unresolved tooltips.

Contract (mirrors discover_entry_points.py / resolve_external_callable.py):
  stdin:  {"files": {"<relative path>": <per-file IR>, ...}, "root"?: "<abs dir>"}
  stdout: {"missing": [{"module": "<import root>", "files": ["<rel>", ...],
                        "declaredIn"?: "<rel manifest>"}]}
  Never raises; always exits 0 with valid JSON on stdout.

Detection is import-ROOT based (`flask`, not `flask.views`) and probes
with importlib.util.find_spec, which locates the module WITHOUT
executing its code. Excluded from probing:
  - stdlib roots (sys.stdlib_module_names)
  - the project's own modules: what the LINKER resolved (2026-12-21). The
    linker stamps `resolvedModules` on an import a script's own folder or a
    sys.path edit answers, and `outOfTree` on one a folder outside the
    project answers (scripts/cross_file_link.py, src/shared/py_imports.ts).
    This check used to guess "the project's own" from each file's first
    path segment only, so on a project whose scripts in tools/ import each
    other by bare name, 46 of 47 "missing packages" were its own scripts,
    and the suggested `pip install` named strangers' PyPI packages
    (`archive`, `history`, `serve`, `lint`).
  - relative imports (import_from with an empty module — libcst keeps
    the leading dots out of the module field)

`declaredIn` names the requirements*.txt / pyproject.toml / Pipfile that
names the package, looked for in the importing file's folder and every
folder above it up to the project root. An import name can differ from its
package name (`yaml` is PyYAML); a short table covers the common ones, and
an undeclared result says only that no manifest names it by that name.
"""
import json
import os
import re
import sys

# 2026-10-02 — UTF-8 on the pipes, whatever the locale: on Windows Python
# reads stdin and writes stdout as cp1252, so the UTF-8 JSON Node pipes in
# came back as mojibake ("→" read as "â†'") and a character cp1252 lacks
# crashed the write.
for _s in (sys.stdin, sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass
import importlib.util

# This script's own folder is sys.path[0]; a project importing a name one of
# VibeGraph's scripts happens to carry would read as installed.
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != _HERE]

# Import names whose package is spelled differently (normalised names).
_PACKAGE_OF = {
    "yaml": ["pyyaml"], "sklearn": ["scikit-learn"], "pil": ["pillow"],
    "cv2": ["opencv-python", "opencv-python-headless", "opencv-contrib-python"],
    "bs4": ["beautifulsoup4"], "dateutil": ["python-dateutil"],
    "dotenv": ["python-dotenv"], "jwt": ["pyjwt"], "attr": ["attrs"],
    "magic": ["python-magic"], "docx": ["python-docx"], "fitz": ["pymupdf"],
    "serial": ["pyserial"], "usb": ["pyusb"], "zmq": ["pyzmq"],
    "psycopg2": ["psycopg2", "psycopg2-binary"], "mysqldb": ["mysqlclient"],
}

_MANIFESTS = ("pyproject.toml", "Pipfile")
_REQ_NAME = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)")


def _norm(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _specs(node: dict) -> list[str]:
    if node.get("type") == "import":
        # "os.path as osp" -> "os.path"
        return [n.split(" as ")[0].strip() for n in node.get("names", []) if n]
    if node.get("type") == "import_from":
        return [node.get("module") or ""]
    return []


def _third_party_roots(ir: dict) -> set[str]:
    roots: set[str] = set()
    for node in ir.get("nodes", []):
        resolved = node.get("resolvedModules") or {}
        elsewhere = node.get("outOfTree") or {}
        for spec in _specs(node):
            if not spec or spec.startswith("."):
                continue
            if spec in resolved or spec in elsewhere:
                continue  # the linker found it in (or beside) the project
            roots.add(spec.split(".")[0])
    return roots


def _local_roots(files: dict) -> set[str]:
    """Fallback for an IR the linker never stamped: a first path segment."""
    local: set[str] = set()
    for rel in files:
        parts = rel.replace("\\", "/").split("/")
        head = parts[0]
        if head.endswith(".py"):
            head = head[: -len(".py")]
        if head and head != "__init__":
            local.add(head)
    return local


def _is_importable(root: str) -> bool:
    try:
        return importlib.util.find_spec(root) is not None
    except Exception:
        # A broken/half-installed package still counts as present — the
        # gap this script surfaces is "not installed", not "unhealthy".
        return True


def _names_in(path: str, base: str) -> set[str]:
    """Normalised package names one manifest declares (never a version)."""
    names: set[str] = set()
    try:
        if base.startswith("requirements") and base.endswith(".txt"):
            with open(path, encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    if line.lstrip().startswith(("#", "-")):
                        continue
                    m = _REQ_NAME.match(line)
                    if m:
                        names.add(_norm(m.group(1)))
            return names
        import tomllib  # Python 3.11+; older interpreters read requirements only
        with open(path, "rb") as fh:
            doc = tomllib.load(fh)
    except Exception:
        return names

    def add_strings(items):
        for s in items or []:
            if isinstance(s, str):
                m = _REQ_NAME.match(s)
                if m:
                    names.add(_norm(m.group(1)))

    def add_keys(table):
        if isinstance(table, dict):
            names.update(_norm(k) for k in table if k.lower() != "python")

    if base == "Pipfile":
        add_keys(doc.get("packages"))
        add_keys(doc.get("dev-packages"))
        return names
    project = doc.get("project") or {}
    add_strings(project.get("dependencies"))
    for group in (project.get("optional-dependencies") or {}).values():
        add_strings(group)
    for group in (doc.get("dependency-groups") or {}).values():
        add_strings(group)
    poetry = (doc.get("tool") or {}).get("poetry") or {}
    add_keys(poetry.get("dependencies"))
    add_keys(poetry.get("dev-dependencies"))
    for group in (poetry.get("group") or {}).values():
        if isinstance(group, dict):
            add_keys(group.get("dependencies"))
    return names


class _Declared:
    """Which manifest above a file names a package; each folder read once."""

    def __init__(self, root: str | None):
        self.root = os.path.abspath(root) if root else None
        self.cache: dict[str, list[tuple[str, set[str]]]] = {}

    def _manifests(self, folder: str) -> list[tuple[str, set[str]]]:
        if folder not in self.cache:
            found = []
            try:
                entries = sorted(os.listdir(folder))
            except OSError:
                entries = []
            for base in entries:
                if base in _MANIFESTS or re.fullmatch(r"requirements.*\.txt", base):
                    path = os.path.join(folder, base)
                    rel = os.path.relpath(path, self.root).replace(os.sep, "/")
                    found.append((rel, _names_in(path, base)))
            self.cache[folder] = found
        return self.cache[folder]

    def find(self, module: str, files: list[str]) -> str | None:
        if not self.root:
            return None
        wanted = {_norm(module), *_PACKAGE_OF.get(module.lower(), [])}
        for rel in files:
            folder = os.path.dirname(os.path.join(self.root, rel))
            while True:
                for manifest, names in self._manifests(folder):
                    if wanted & names:
                        return manifest
                if os.path.abspath(folder) == self.root:
                    break
                parent = os.path.dirname(folder)
                if parent == folder or not parent.startswith(self.root):
                    break
                folder = parent
        return None


def check(files: dict, root: str | None = None) -> list[dict]:
    stdlib = set(getattr(sys, "stdlib_module_names", ()))
    local = _local_roots(files)
    seen: dict[str, list[str]] = {}
    for rel, ir in files.items():
        for mod in _third_party_roots(ir):
            if mod in stdlib or mod in local:
                continue
            seen.setdefault(mod, []).append(rel)
    declared = _Declared(root)
    missing = []
    for mod in sorted(seen):
        if not _is_importable(mod):
            importers = sorted(set(seen[mod]))
            entry = {"module": mod, "files": importers}
            where = declared.find(mod, importers)
            if where:
                entry["declaredIn"] = where
            missing.append(entry)
    return missing


def main() -> int:
    try:
        payload = json.load(sys.stdin)
        files = payload.get("files", {}) or {}
        root = payload.get("root")
        missing = check(files, root if isinstance(root, str) else None)
    except Exception:
        missing = []
    json.dump({"missing": missing}, sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
