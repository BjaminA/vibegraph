"""effect_target.py - where a reached effect goes, read from what the IR holds.

build_system_tier.py draws one edge per effect a thread reaches. For http it
named the host from a URL in the call's PREVIEW, and every call without one
went to a single `external_http:unknown` card: on a 1,274-file project that
was 77 of 79 http edges, from calls whose URL sat in the arguments, was a
same-origin path, or had already been joined to a route here by a crossing.
An http target is now read, in order, from:

  1. the crossing index (src/server/crossings.ts), joined on thread, file and
     node: a route in this project serves the path, so the call is a `calls`
     edge into that route, at the crossing's own confidence;
  2. a URL literal that STARTS the URL argument names the host (high); one
     written inside it, such as a fallback default, names it at low;
  3. anything else is unresolved, with the reason, and is counted on the
     caller's subsystem. Unresolved calls never share a made-up host.

Cache is still a name match, now over a call's NAME only: a JS IIFE or a call
nested in `expect(...)` carries its whole expression as funcName, so a comment
or a string that said "cache" made a cache card.
"""

import re

# Cache name-match: an identifier-boundary hit on redis / memcache(d) /
# cache in the call's name. Heuristic, low fidelity, acknowledged
# (PLAN-v5 §1.2): `r = redis.Redis(); r.get()` is not caught (the receiver
# name carries no signal), and a local `cache = new Map()` is.
_CACHE_RE = re.compile(r"(?:^|[^A-Za-z0-9_])(redis|memcached|memcache|cache)(?:[^A-Za-z0-9_]|$)", re.I)
# A call's NAME (`cache.get`, `redis_client.set`), never expression text.
_NAME_PATH = re.compile(r"^[A-Za-z_$][\w$]*(?:\.[\w$]+)*$")

_HOST = r"([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::\d+)?)"
# A URL that starts the argument: scheme (or protocol-relative) + a written host.
_URL_START = re.compile(r"^(?:https?:)?//" + _HOST + r"(?=[/?#]|$)")
# A quoted URL literal anywhere inside the argument (a fallback default).
_URL_QUOTED = re.compile(r"[\"'`]https?://" + _HOST + r"(?=[/?#\"'`])")
_SCHEME = re.compile(r"^(?:https?:)?//")
# A statement that opens with a call whose first argument is a URL literal.
_CHAIN_HEAD_URL = re.compile(r"^[A-Za-z_$][\w$.]*\(\s*[rRbBfFuU]{0,2}[\"'`](?:https?:)?//" + _HOST + r"(?=[/?#\"'`])")
# A leading interpolation: `${BASE}`, `$BASE_URL`, `{base}` (an f-string).
_INTERP_HEAD = re.compile(r"^(?:\$\{[^}]*\}|\$[A-Za-z_]\w*|\{[^}]*\})")
_STRING_PREFIX = re.compile(r"^[rRbBfFuU]{1,2}(?=[\"'`])")
# curl / wget flags whose next word is their value, not the URL.
_VALUE_FLAGS = {
    "-o", "-O", "-H", "-d", "-u", "-X", "-w", "-A", "-e", "-F", "-T", "-x", "-b", "-c", "-m",
    "--output", "--header", "--data", "--data-raw", "--data-binary", "--data-urlencode",
    "--user", "--request", "--write-out", "--user-agent", "--referer", "--form",
    "--upload-file", "--proxy", "--cookie", "--cookie-jar", "--max-time", "--connect-timeout",
}
# Python keyword arguments that carry the URL.
_URL_KWARGS = ("url", "uri", "endpoint")


def is_call_node(node):
    return node.get("type") == "call" or node.get("valueKind") == "call"


def is_cache_call(node):
    if not is_call_node(node):
        return False
    name = node.get("callTarget") or node.get("funcName") or ""
    return bool(_NAME_PATH.match(name)) and bool(_CACHE_RE.search(name))


def _unquote(text):
    """One layer of quotes off. An argument's text can be cut short, so an
    opening quote goes even when its partner is missing."""
    s = _STRING_PREFIX.sub("", text.strip())
    if s and s[0] in "\"'`":
        q, s = s[0], s[1:]
        if s.endswith(q):
            s = s[:-1]
    return s


def _args(node):
    out = [kw.get("value") for kw in node.get("kwargs") or []
           if isinstance(kw, dict) and kw.get("name") in _URL_KWARGS and isinstance(kw.get("value"), str)]
    own = [a for a in node.get("args") or [] if isinstance(a, str)]
    # 2026-11-03 (M-DECLARED.5): a chained call (`requests.get(url).json()`)
    # keeps its FIRST call's own arguments (parse_cst chainHead)
    head = node.get("chainHead")
    if not own and isinstance(head, dict):
        own = [a for a in head.get("args") or [] if isinstance(a, str)]
    return out + own


def _url_arg(args):
    """The argument that holds the URL, unquoted, or None.

    fetch / requests / axios take it first. A command line (`curl -s -X GET
    "$url"`) takes it as the first word that is neither a flag nor a flag's
    value."""
    if not args:
        return None
    if not args[0].strip().startswith("-"):
        return _unquote(args[0])
    skip = False
    for raw in args:
        word = raw.strip()
        if skip:
            skip = False
        elif word in _VALUE_FLAGS:
            skip = True
        elif not word.startswith("-"):
            return _unquote(word)
    return None


def url_host(node):
    """(host, "high" | "low") read from the call's URL, or (None, None)."""
    args = _args(node)
    url = _url_arg(args)
    if url is not None:
        m = _URL_START.match(url)
        if m:
            return m.group(1).lower(), "high"
        m = _URL_QUOTED.search(url)
        return (m.group(1).lower(), "low") if m else (None, None)
    # No arguments kept for the call: a chain (`requests.get("…").json()`)
    # keeps the outer call's, so the statement text is what there is. A URL
    # that starts the first call's argument list is as good as an argument.
    preview = node.get("preview") or ""
    m = _CHAIN_HEAD_URL.match(preview)
    if m:
        return m.group(1).lower(), "high"
    m = _URL_QUOTED.search(preview)
    return (m.group(1).lower(), "low") if m else (None, None)


def unresolved_reason(node):
    """Why the call's host cannot be read, said plainly."""
    url = _url_arg(_args(node))
    if url is None:
        return "no URL argument was kept"
    if url.startswith("/") and not url.startswith("//"):
        return "a same-origin path no route here was matched to"
    if _SCHEME.match(url):
        return "the host is built at run time"
    head = _INTERP_HEAD.match(url)
    if head:
        return "the base URL is a variable" if url[head.end():].startswith("/") else "the URL is a variable"
    if _NAME_PATH.match(url):
        return "the URL is a variable"
    return "the URL is computed"


def http_target(node, crossing=None):
    """Where an http call goes: {to, kind, confidence, evidence} for an edge,
    or {unresolved: reason}. `crossing` is this call's crossing, if any:
    {confidence, targets: [route entry point id, ...]}."""
    if crossing:
        targets = crossing.get("targets") or []
        conf = crossing.get("confidence")
        # A route entry point owns `backend` in this tier (_thread_owner).
        if conf in ("path", "path+method") and len(targets) == 1:
            return {"to": "backend:" + targets[0], "kind": "calls", "confidence": conf, "evidence": "crossing"}
        if conf == "ambiguous" and targets:
            # several routes here serve the path: the subsystem is known, the route is not
            return {"to": "backend", "kind": "calls", "confidence": "ambiguous", "evidence": "crossing"}
    host, conf = url_host(node)
    if host:
        return {"to": "external_http:" + host, "kind": "effect", "confidence": conf, "evidence": "effectKind"}
    return {"unresolved": unresolved_reason(node)}


# ── route matching for the frontend text scan (build_system_tier.py) ──

def route_prefix(route):
    """Static prefix of a route: cut at the first path parameter.

    `/users/<int:uid>` -> `/users/`, `/api/users` -> `/api/users`,
    `/items/{id}` -> `/items/`.
    """
    for i, ch in enumerate(route):
        if ch in "<{":
            return route[:i]
        if ch == ":" and i > 0 and route[i - 1] == "/":
            return route[:i]
    return route


def match_routes(literal, route_eps):
    """Return the route entry points whose static prefix is the LONGEST
    prefix matching this literal (ties all returned)."""
    best_len = -1
    best = []
    for ep, prefix in route_eps:
        if literal == ep["metadata"].get("route") or literal == prefix or \
           (prefix.endswith("/") and literal.startswith(prefix)) or \
           literal.startswith(prefix + "/"):
            if len(prefix) > best_len:
                best_len, best = len(prefix), [ep]
            elif len(prefix) == best_len:
                best.append(ep)
    return best


# ── joining a thread's http call to its crossing ──

def crossing_finder(crossings):
    """A lookup (entryPointId, file, nodeId, line) -> the http crossing there.
    A crossing is per thread (crossings.ts), and sibling calls can share a
    structural id, so the line is part of the key when the crossing has one."""
    by_key = {}
    for c in crossings or []:
        if c.get("kind", "http") == "http":
            by_key[(c.get("entryPointId"), c.get("file"), c.get("nodeId"), c.get("line"))] = c
    return lambda ep, file, nid, line: by_key.get((ep, file, nid, line)) or by_key.get((ep, file, nid, None))


# ── what a card says about the calls it could not place ──

# Call sites listed per card; the count and the reasons cover every one.
UNRESOLVED_REFS = 8


def unresolved_record(by_kind):
    """{effectKind: {count, reasons: {reason: n}, refs}} for one card, from
    {effectKind: {(file, line): reason}}: the distinct call sites whose target
    the IR does not say, and why."""
    out = {}
    for kind in sorted(by_kind):
        sites = by_kind[kind]
        reasons = {}
        for reason in sites.values():
            reasons[reason] = reasons.get(reason, 0) + 1
        refs = sorted(sites, key=lambda r: (r[0], r[1] if r[1] is not None else -1))
        out[kind] = {
            "count": len(sites),
            "reasons": dict(sorted(reasons.items(), key=lambda kv: (-kv[1], kv[0]))),
            "refs": [f"{f}:{ln}" for f, ln in refs[:UNRESOLVED_REFS]],
        }
    return out
