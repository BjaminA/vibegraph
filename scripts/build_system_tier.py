#!/usr/bin/env python3
"""build_system_tier.py — M19.1 system-tier aggregator (PLAN-v5 §1.3).

Rolls the project envelope's already-parsed data (per-file IRs +
entryPoints[] + threads[]) up one level into the ``system`` field:
``subsystems[]`` and cross-subsystem ``edges[]``. This is *pure
derivation* — it reads ``effectKind`` / ``callTarget`` / ``preview`` off
the per-file IR and never re-parses Python. Per PLAN-v5 §0.3 (the LIGHT
path) the system tier stays language-shallow: Python is deep-parsed
upstream; the frontend is a single node.

The ONE place this crosses the JS boundary is a *text* scan of frontend
source for route-path string literals (no JS parser, no AST) — emitted
as low-confidence ``calls`` edges.

How edges are derived (PLAN-v5 §1.3, §1.4):
  - ``effect`` edges (confidence ``high``): for each thread, find the
    functions it reaches (its seed/step nodes), then every per-file IR
    node carrying ``effectKind`` (db/http) — or matching the cache
    name-match heuristic — whose structural id sits *inside* a reached
    function. Each becomes an edge from the thread's owning endpoint to
    the target subsystem, carrying ``viaThread`` (the drill-down handle).
    Because edges are built by walking ``threads[]``, every effect edge
    traces back to a thread — threads ARE the drill-down.
  - ``calls`` edges (confidence ``low``): if a frontend is detected,
    scan its source as text for string literals matching a route's
    static prefix.

Cache is classified HERE, at the aggregation layer, by name-match over
existing IR fields — NOT a new per-file ``effectKind`` member. This is
what keeps the per-file IR frozen (PLAN-v5 §6, Q6).

Where an effect goes is effect_target.py's answer (2026-10-28): an http
call joined by a crossing becomes a ``calls`` edge into the route that
serves it; one whose URL names a host goes to that host; any other is
counted on the caller's card as ``unresolvedEffects``, with the reason,
and never drawn to a shared "unknown" host.

stdin  : { "files": {<relpath>: <per-file IR>, ...},
           "entryPoints": [...], "threads": [...],
           "projectRoot": "<abs path>",  # optional; enables frontend scan
           "crossings": [{entryPointId, file, nodeId, confidence, targets}]
                                         # optional; the http crossings
         }
stdout : { "system": { "subsystems": [...], "edges": [...] } }
"""

import json
import os
import re
import sys

from effect_target import crossing_finder, http_target, is_cache_call, match_routes, route_prefix, unresolved_record

# 2026-10-02 — UTF-8 on the pipes, whatever the locale: on Windows Python
# reads stdin and writes stdout as cp1252, so the UTF-8 JSON Node pipes in
# came back as mojibake ("→" read as "â†'") and a character cp1252 lacks
# crashed the write.
for _s in (sys.stdin, sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass


# ── subsystem ordering (L-R reading: frontend → backend → cache/db/ext) ──
_KIND_ORDER = {
    "frontend": 0,
    "backend": 1,
    "cache": 2,
    "db": 3,
    # 5.4 - the local-resource effects read after the stores and before
    # the remote host: the L-R order is roughly 'how far from this process'.
    "fs": 4,
    "subprocess": 5,
    "log": 6,
    "external_http": 7,
    "library": 8,
}

# Frameworks we recognise from a frontend package.json dependency.
_FW_DEPS = {
    "react": "React",
    "react-dom": "React",
    "next": "Next.js",
    "vue": "Vue",
    "@angular/core": "Angular",
    "svelte": "Svelte",
    "solid-js": "Solid",
}
# Component-file extensions that, on their own, signal a frontend.
_COMPONENT_EXT = (".jsx", ".tsx", ".vue", ".svelte")
# Extensions we text-scan for route-path string literals.
_SCAN_EXT = (".jsx", ".tsx", ".vue", ".svelte", ".js", ".ts", ".mjs")
_SKIP_DIRS = {"node_modules", "__pycache__", ".git", ".vibegraph", "dist", "build"}


def _ignored_dirs(root):
    """Folders the project's .vibegraphignore names (src/server/project_ignore.ts
    is the full reader): bare names anywhere, and root-relative paths. Globs
    are the TypeScript walkers' business; this walk only scans for routes."""
    names, prefixes = set(), []
    lines = []
    try:
        with open(os.path.join(root, ".vibegraphignore"), encoding="utf-8") as fh:
            lines = fh.read().splitlines()
    except OSError:
        pass
    lines += [x for x in os.environ.get("VG_IGNORE", "").split(",") if x]
    for raw in lines:
        p = raw.strip()
        if not p or p.startswith("#") or "*" in p or "?" in p:
            continue
        p = p.lstrip("./").rstrip("/") if p.startswith("./") else p.lstrip("/").rstrip("/")
        if "/" in p:
            prefixes.append(p)
        elif p:
            names.add(p)
    return names, prefixes

# An effectKind already classified upstream maps to a subsystem.
#
# PLAN-v5 5.4 parked fs/subprocess/log as "intra-backend detail". On a
# ONE-language web service that reading held. It stopped holding when the
# polyglot examples arrived: fleet's ops scripts ARE subprocess and remote
# work (ssh, make, psql) and their whole story is what the shell does to
# the services, which the architecture view could not show at all. They
# are subsystems now, derived from the same per-file effectKind the IR
# already stamps - no new evidence, and no per-file IR change (the Q6
# floor: this classification lives at the aggregation layer, never on an
# IR node).
_EFFECT_TO_SUBSYSTEM = {
    "db": "db", "http": "external_http",
    "fs": "fs", "subprocess": "subprocess", "log": "log",
}

# A leading-slash string literal (single / double / backtick quoted).
_LITERAL_RE = re.compile(r"""(['"`])(/[^'"`\n]*?)\1""")


def _reached_functions(thread):
    """file -> set(function irNodeId) the thread steps through.

    seed/step nodes carry the (file, irNodeId) of a function the thread
    enters. Effect IR nodes are *children* of those functions, matched by
    structural-path prefix in _effects_in.
    """
    out = {}
    for n in thread.get("nodes", []):
        if n.get("kind") in ("seed", "step") and n.get("file") and n.get("irNodeId"):
            out.setdefault(n["file"], set()).add(n["irNodeId"])
    return out


def _within(node_id, fn_id):
    return node_id == fn_id or node_id.startswith(fn_id + "/")


def _effects_in(files, reached, crossing_at):
    """Yield (effect_kind, target, file, line) for every effect-bearing IR
    node inside a reached function. `target` is effect_target's answer:
    {to, kind, confidence, evidence}, or {unresolved: reason}."""
    for file, fn_ids in reached.items():
        ir = files.get(file)
        if not ir:
            continue
        for node in ir.get("nodes", []):
            nid = node.get("id", "")
            if not any(_within(nid, f) for f in fn_ids):
                continue
            ek = node.get("effectKind")
            if ek == "http":
                yield "http", http_target(node, crossing_at(file, nid, node.get("line"))), file, node.get("line")
            elif ek in ("db", "fs", "subprocess", "log"):
                # 5.4 - fs/subprocess/log promoted. Same evidence class as
                # db: an effectKind the parser already stamped.
                yield ek, {"to": ek, "kind": "effect", "confidence": "high", "evidence": "effectKind"}, file, node.get("line")
            elif is_cache_call(node):
                # a name match is a heuristic, and says so
                yield "cache", {"to": "cache", "kind": "effect", "confidence": "low", "evidence": "name-match"}, file, node.get("line")


def _thread_owner(entry_point, has_routes):
    """Which subsystem owns this thread's endpoint (PLAN-v5 §1.5, M-NN-2).

    Manual seeds and entry-point-less threads roll into ``library``.
    ``backend`` means *web* backend: route entries always own it, and
    other non-manual entries (cli / public_api / model / test) only roll
    into it when the project has routes at all — a routeless project's
    entry points own ``library``.
    """
    if entry_point is None or entry_point.get("kind") == "manual":
        return "library"
    if entry_point.get("kind") == "route":
        return "backend"
    return "backend" if has_routes else "library"


def _fmt_refs(ref_set):
    return [f"{f}:{ln}" for (f, ln) in sorted(ref_set, key=lambda r: (r[0], r[1] if r[1] is not None else -1))]


def _subsystem_of(endpoint):
    """The card an edge endpoint lands on: `external_http:<host>` is its own
    card; `backend:<ep>` / `library:<ep>` are their owner's."""
    return endpoint if endpoint.startswith("external_http:") else endpoint.split(":", 1)[0]


# ── frontend detection + route-string scan (the one text-only crossing) ──

def _detect_frontend(root):
    """Return {label, framework, detectedBy, path, scanFiles} or None.

    Detection is convention-only: a package.json with a known UI-framework
    dep, and/or the presence of component files. No JS is parsed.
    """
    if not root or not os.path.isdir(root):
        return None
    framework = None
    pkg_dep = None
    pkg_dir = None
    component_count = 0
    scan_files = []
    ig_names, ig_prefixes = _ignored_dirs(root)

    def _kept(dirpath, d):
        rel = os.path.relpath(os.path.join(dirpath, d), root).replace(os.sep, "/")
        return d not in ig_names and not any(rel == p or rel.startswith(p + "/") for p in ig_prefixes)

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in _SKIP_DIRS and not d.startswith(".") and _kept(dirpath, d)]
        for fn in sorted(filenames):
            full = os.path.join(dirpath, fn)
            if fn == "package.json" and framework is None:
                try:
                    with open(full, encoding="utf-8") as fh:
                        pkg = json.load(fh)
                    deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
                    for dep, label in _FW_DEPS.items():
                        if dep in deps:
                            framework, pkg_dep, pkg_dir = label, dep, dirpath
                            break
                # A package.json we cannot read or cannot parse tells us no
                # framework, and that is the honest answer. Narrow on
                # purpose: `except Exception` here also swallowed a bug in
                # the dependency walk above it and reported "no framework".
                except (OSError, UnicodeDecodeError, json.JSONDecodeError, AttributeError):
                    pass
            if fn.endswith(_COMPONENT_EXT):
                component_count += 1
            if fn.endswith(_SCAN_EXT):
                scan_files.append(full)
    if framework is None and component_count == 0:
        return None
    detected = []
    if pkg_dep:
        detected.append(f"package.json:{pkg_dep}")
    if component_count:
        detected.append(f"{component_count} component file(s)")
    # Frontend root: the package.json dir if found, else the common parent
    # of the scanned files.
    base = pkg_dir or (os.path.commonpath(scan_files) if scan_files else root)
    if os.path.isfile(base):
        base = os.path.dirname(base)
    rel_path = os.path.relpath(base, root)
    return {
        "label": (framework + " app") if framework else "Frontend",
        "framework": framework,
        "detectedBy": " + ".join(detected),
        "path": "" if rel_path == "." else rel_path,
        "scanFiles": sorted(scan_files),
    }


def _scan_calls_edges(frontend, entry_points, root):
    """Text-scan frontend source for route-path literals -> calls edges."""
    route_eps = [
        (ep, route_prefix(ep["metadata"].get("route", "")))
        for ep in entry_points
        if ep.get("kind") == "route" and ep.get("metadata", {}).get("route")
    ]
    if not route_eps:
        return {}
    # (from, to) -> set of (relfile, line)
    edges = {}
    for full in frontend["scanFiles"]:
        rel = os.path.relpath(full, root)
        try:
            with open(full, encoding="utf-8") as fh:
                text = fh.read()
        # A file we cannot open or decode is a file we cannot scan, and
        # skipping it is right. Narrow on purpose: `except Exception` here
        # would also have swallowed a bug in the scan below it.
        except (OSError, UnicodeDecodeError):
            continue
        for lineno, line in enumerate(text.splitlines(), 1):
            for m in _LITERAL_RE.finditer(line):
                literal = m.group(2)
                static = literal.split("${", 1)[0].split("{", 1)[0]
                for ep in match_routes(static, route_eps):
                    key = ("frontend", "backend:" + ep["id"])
                    edges.setdefault(key, set()).add((rel, lineno))
    return edges


def build_system(files, entry_points, threads, project_root=None, crossings=None):
    ep_by_id = {ep["id"]: ep for ep in entry_points}
    has_routes = any(ep.get("kind") == "route" for ep in entry_points)
    find_crossing = crossing_finder(crossings)

    # ── thread edges, keyed (from, to, kind, effectKind, confidence) -> refs ──
    thread_edges = {}
    edge_evidence = {}
    # owner subsystem -> effectKind -> {(file, line): reason}
    unresolved = {}
    # owner subsystem -> the threads whose effects there were only counted:
    # they still run from that card (threadRefs)
    unresolved_threads = {}
    for thread in threads:
        epid = thread.get("entryPointId")
        ep = ep_by_id.get(epid)
        owner = _thread_owner(ep, has_routes)
        from_id = f"{owner}:{epid}" if epid else owner
        reached = _reached_functions(thread)
        crossing_at = lambda file, nid, line: find_crossing(epid, file, nid, line)  # noqa: E731
        for effect_kind, target, file, line in _effects_in(files, reached, crossing_at):
            if "unresolved" in target:
                unresolved.setdefault(owner, {}).setdefault(effect_kind, {})[(file, line)] = target["unresolved"]
                if epid:
                    unresolved_threads.setdefault(owner, set()).add(epid)
                continue
            key = (from_id, target["to"], target["kind"], effect_kind, target["confidence"])
            thread_edges.setdefault(key, set()).add((file, line))
            edge_evidence[key] = target["evidence"]

    # ── calls edges (frontend text-scan) ──
    frontend = _detect_frontend(project_root) if project_root else None
    calls_edges = _scan_calls_edges(frontend, entry_points, project_root) if frontend else {}

    # ── assemble edge list ──
    edges = []
    for key, refs in thread_edges.items():
        from_id, to_id, edge_kind, effect_kind, confidence = key
        edge = {"from": from_id, "to": to_id, "kind": edge_kind}
        # a call into a route here is not an effect: effectKind stays on effect edges
        if edge_kind == "effect":
            edge["effectKind"] = effect_kind
        edge.update({
            "confidence": confidence,
            "evidence": edge_evidence[key],
            "viaThread": from_id.split(":", 1)[1] if ":" in from_id else None,
            "refs": _fmt_refs(refs),
        })
        edges.append(edge)
    for (from_id, to_id), refs in calls_edges.items():
        edges.append({
            "from": from_id,
            "to": to_id,
            "kind": "calls",
            "confidence": "low",
            "evidence": "string-scan",
            "refs": _fmt_refs(refs),
        })
    edges.sort(key=lambda e: (e["kind"], e["from"], e["to"], e.get("effectKind") or "", e["confidence"]))

    # ── subsystems referenced by edges + structural ones ──
    referenced = set(unresolved)
    for e in edges:
        for endpoint in (e["from"], e["to"]):
            referenced.add(_subsystem_of(endpoint))

    subsystems = []

    # backend — requires web routes (M-NN-2): emitted when route entries
    # exist, or an edge already references it. Routeless non-manual
    # entries (cli / public_api / model / test) own `library` instead.
    non_manual_eps = [ep for ep in entry_points if ep.get("kind") != "manual"]
    route_eps = [ep for ep in non_manual_eps if ep.get("kind") == "route"]
    library_eps = [] if has_routes else non_manual_eps
    if route_eps or "backend" in referenced:
        framework = next((ep.get("framework") for ep in route_eps if ep.get("framework")), None)
        if framework is None:
            framework = next((ep.get("framework") for ep in non_manual_eps if ep.get("framework")), None)
        subsystems.append({
            "id": "backend",
            "kind": "backend",
            "label": (framework.capitalize() + " backend") if framework else "Backend",
            "framework": framework,
            "endpointRefs": sorted(ep["id"] for ep in route_eps),
            "fileCount": len(files),
        })

    # frontend — convention-detected
    if frontend:
        subsystems.append({
            "id": "frontend",
            "kind": "frontend",
            "label": frontend["label"],
            "framework": frontend["framework"],
            "detectedBy": frontend["detectedBy"],
            "path": frontend["path"],
        })

    # cache / db / external_http:<host> / library — on demand from edges
    if "cache" in referenced:
        subsystems.append({"id": "cache", "kind": "cache", "label": "Cache", "evidence": "name-match"})
    if "db" in referenced:
        subsystems.append({"id": "db", "kind": "db", "label": "Database", "evidence": "effectKind:db"})
    # 5.4 - the three effects v5 parked. Each is emitted only when a thread
    # actually reaches one, so a project that touches no files and spawns
    # nothing shows no card rather than three empty ones.
    for kind, label in (("fs", "Filesystem"), ("subprocess", "Subprocess"), ("log", "Logging")):
        if kind in referenced:
            subsystems.append({
                "id": kind, "kind": kind, "label": label,
                "evidence": "effectKind:" + kind,
            })
    for host in sorted(s for s in referenced if s.startswith("external_http:")):
        subsystems.append({
            "id": host,
            "kind": "external_http",
            "label": host.split(":", 1)[1],
            "evidence": "effectKind:http",
        })
    if "library" in referenced or library_eps:
        card = {
            "id": "library",
            "kind": "library",
            "label": "Library / internal",
        }
        if library_eps:
            # The routeless project's own entry points — the card owns
            # them exactly as backend owns its routes (M-NN-2).
            card["endpointRefs"] = sorted(ep["id"] for ep in library_eps)
            card["fileCount"] = len(files)
        subsystems.append(card)

    # -- PLAN-v5 5.3: a thread surfaces in EVERY subsystem it touches --
    #
    # v5 modelled a thread as belonging to one subsystem, its entry
    # point's. That was never true of the interesting threads: fleet's
    # ingest_route is a backend route that also writes the db and posts a
    # webhook, and reading it as "a backend thread" hides two thirds of
    # what it does.
    #
    # No new evidence is needed -- every effect edge ALREADY carries the
    # thread it came from (`viaThread`, the M19 drill-down handle). This
    # is that data, read the other way round: per subsystem, the threads
    # that reach it. A card with no threadRefs touches nothing and says
    # nothing, rather than claiming an empty list.
    threads_by_subsystem = {owner: set(eps) for owner, eps in unresolved_threads.items()}
    for e in edges:
        via = e.get("viaThread")
        if not via:
            continue  # a text-scan `calls` edge has no thread handle
        # a crossing's `calls` edge lands on `backend:<route>`: the card is `backend`
        threads_by_subsystem.setdefault(_subsystem_of(e["to"]), set()).add(via)
        # The OWNING side too: the thread is equally "in" the subsystem it
        # runs from, which is what makes the relation many-to-many.
        owner = e["from"].split(":", 1)[0]
        if owner:
            threads_by_subsystem.setdefault(owner, set()).add(via)
    for sub in subsystems:
        refs = sorted(threads_by_subsystem.get(sub["id"], ()))
        if refs:
            sub["threadRefs"] = refs
        if sub["id"] in unresolved:
            sub["unresolvedEffects"] = unresolved_record(unresolved[sub["id"]])

    subsystems.sort(key=lambda s: (_KIND_ORDER.get(s["kind"], 99), s["id"]))
    return {"subsystems": subsystems, "edges": edges}


def main():
    payload = json.load(sys.stdin)
    system = build_system(
        payload.get("files", {}),
        payload.get("entryPoints", []),
        payload.get("threads", []),
        payload.get("projectRoot"),
        payload.get("crossings"),
    )
    json.dump({"system": system}, sys.stdout, indent=2)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
