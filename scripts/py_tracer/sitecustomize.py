"""VibeGraph's run recorder for Python (2026-11-03, M-DECLARED.7).

`vibegraph-knowledge trace run -- <command>` puts this folder first on
PYTHONPATH and VG_TRACE_ROOT in the environment, so every Python process the
command starts loads it at start-up, as Python loads any sitecustomize.

What it records, to .vibegraph/traces/<run>.jsonl, the file the Node recorder
writes: one line per distinct file operation inside the project, seen through
`sys.addaudithook` (`open`, `os.remove`, `os.rename`), as
{ actor, action, zone, caller, at }: the process's own script (relative), read
or write, the ZONE the path falls in, and the project line that made the call.
The path is matched against the static reading's file families in
.vibegraph/trace/config.json here, in the process; only the zone is written.
A path no family holds is written as "unmatched" with its folder (two levels at
most, digits collapsed) and its extension: never a file name, never a value.

It does nothing, and writes nothing, unless tracing is enabled and not
forbidden for the project and the process's own script is inside it. It never
imports project code. A project's own sitecustomize, further down the path,
still runs.
"""

import os
import sys

MAX_EVENTS = 5000
_HERE = os.path.dirname(os.path.abspath(__file__))


def _chain():
    """The project's own sitecustomize, if one sits further down the path. An
    error in it is the project's own: it reaches site.py, which reports it as
    it would with no recorder loaded."""
    import importlib.machinery
    import importlib.util
    rest = [p for p in sys.path if isinstance(p, str) and os.path.abspath(p or ".") != _HERE]
    spec = importlib.machinery.PathFinder.find_spec("sitecustomize", rest)
    if spec is None or spec.loader is None or os.path.abspath(spec.origin or "") == os.path.abspath(__file__):
        return
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)


def _install():
    root = os.environ.get("VG_TRACE_ROOT")
    if not root or not hasattr(sys, "addaudithook"):
        return
    import json
    import re
    import time
    root = os.path.abspath(root)
    roots = {root, os.path.realpath(root)}
    try:
        with open(os.path.join(root, ".vibegraph", "trace.json"), encoding="utf-8") as f:
            setting = json.load(f)
        if not setting.get("enabled") or setting.get("forbidden"):
            return
        with open(os.path.join(root, ".vibegraph", "trace", "config.json"), encoding="utf-8") as f:
            cfg = json.load(f)
    except Exception:
        return
    families = []
    for p in cfg.get("paths") or []:
        try:
            families.append((p["zone"], re.compile(p["regex"])))
        except (KeyError, TypeError, re.error):
            continue  # a malformed family is left out; the others still match
    traces = os.path.join(root, ".vibegraph", "traces")
    run = "run-%s-py%d" % (time.strftime("%Y-%m-%dT%H-%M-%S", time.gmtime()), os.getpid())
    out = os.path.join(traces, run + ".jsonl")
    skip_dirs = ("/.vibegraph/", "/.git/", "/__pycache__/", "/site-packages/", "/.venv/", "/venv/", "/node_modules/")
    skip_ext = (".py", ".pyc", ".pyo", ".pyd", ".so", ".pth")
    state = {"busy": False, "n": 0, "seen": set(), "actor": None}

    def inside(p):
        try:
            if isinstance(p, int):
                return None
            p = os.fsdecode(os.fspath(p))
        except Exception:
            return None
        a = os.path.abspath(p)
        for r in roots:
            if a.startswith(r + os.sep):
                return os.path.relpath(a, r).replace(os.sep, "/")
        return None

    def rel_of(p):
        rel = inside(p)
        if rel is None or any(d in "/" + rel + "/" for d in skip_dirs) or rel.endswith(skip_ext):
            return None
        return rel

    def actor():
        # the script once Python has set it (`-m` sets __main__.__file__ late),
        # so an answer is kept only once there is one
        if not state["actor"]:
            main = sys.modules.get("__main__")
            f = getattr(main, "__file__", None) or (sys.argv[0] if getattr(sys, "argv", None) and sys.argv[0] not in ("", "-c", "-m") else None)
            rel = inside(f) if f else None
            state["actor"] = rel if rel and "/site-packages/" not in "/" + rel else None
        return state["actor"]

    def caller():
        try:
            f = sys._getframe(2)
        except Exception:
            return None
        for _ in range(60):
            if f is None:
                return None
            name = f.f_code.co_filename
            if name != __file__:
                a = os.path.abspath(name)
                for r in roots:
                    if a.startswith(r + os.sep) and "/site-packages/" not in a.replace(os.sep, "/"):
                        return "%s:%d" % (os.path.relpath(a, r).replace(os.sep, "/"), f.f_lineno)
            f = f.f_back
        return None

    def family(rel):
        parts = rel.split("/")
        name = parts[-1]
        ext = os.path.splitext(name)[1] if "." in name.lstrip(".") else ""
        folders = [re.sub(r"\d+", "{n}", s) for s in parts[:-1]]
        if len(folders) > 2:
            return "/".join(folders[:2]) + "/**/*" + ext
        return "/".join(folders + ["*" + ext])

    def record(action, rel):
        zone = next((z for z, rx in families if rx.match(rel)), "unmatched")
        line = {"actor": actor(), "action": action, "zone": zone, "caller": caller(), "source": "vibegraph-tracer"}
        if zone == "unmatched":
            line["family"] = family(rel)
        key = (action, zone, line.get("family"), line["caller"])
        if key in state["seen"] or state["n"] >= MAX_EVENTS:
            return
        state["seen"].add(key)
        state["n"] += 1
        line["at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        try:
            if state["n"] == 1:
                os.makedirs(traces, exist_ok=True)
            with open(out, "a", encoding="utf-8") as f:
                f.write(json.dumps(line) + "\n")
        except OSError:
            pass  # a recorder that cannot write records nothing; the program goes on

    WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC

    def hook(event, args):
        if state["busy"] or event not in ("open", "os.remove", "os.rename"):
            return
        state["busy"] = True
        try:
            if event == "open":
                rel = rel_of(args[0])
                if rel is None or not actor():
                    return
                mode, flags = args[1], args[2] if len(args) > 2 else 0
                if isinstance(mode, str):
                    write = any(c in mode for c in "wax+")
                else:
                    write = bool((flags or 0) & WRITE_FLAGS)
                record("write" if write else "read", rel)
            elif event == "os.remove":
                rel = rel_of(args[0])
                if rel is not None and actor():
                    record("write", rel)
            else:
                rel = rel_of(args[1])
                if rel is not None and actor():
                    record("write", rel)
        except Exception:
            # deliberate: an exception escaping an audit hook is raised from
            # the program's own open(); a lost line is honest, a broken run is not
            pass
        finally:
            state["busy"] = False

    sys.addaudithook(hook)


try:
    _install()
finally:
    _chain()
