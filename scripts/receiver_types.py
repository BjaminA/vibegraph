"""RECEIVER TYPES, AND THE FILE EFFECTS THEY DECIDE (2026-10-29).

A field review found a generator reported "effects: none" while it wrote its
output: `path.write_text(...)` on a variable holding a `Path` is a call on a
local name, so the parser's string match (parse_cst._classify_effect_kind)
never saw a file write, and 162 thread contracts said the same. The type of
the receiver decides the effect, not the spelling of the call.

A pass over one file's emitted IR, flow-insensitive per scope (a function,
else the module):
  - a name is a `Path` when EVERY binding of it in its scope says so: a
    `Path(...)` / `pathlib.Path(...)` / `Path.cwd()` / `Path.home()` value, a
    `/` or `.parent` / `.joinpath()` / `.with_suffix()` ... on a `Path`, a call
    of a function of this file annotated `-> Path`, a parameter annotated
    `Path` (Optional / union included), or the target of a `for` over a
    `Path`'s `.glob()` / `.rglob()` / `.iterdir()` (in `sorted()` too); a
    module binding is seen from a function that does not bind the name
    itself; a call of a function of this file whose every `return` gives a
    `Path` (both arms of `a if c else b`); `self.<attr>` in every method of
    a class when every assignment to it in the class says so;
  - a call `name.method(...)` (through `.parent` / `.joinpath()` ... on the
    way) whose receiver is a `Path` is a file effect when the method is one of
    the table below, with its operation: read, write or delete; so is one on
    a receiver the parser kept as `receiverText` (`(root / "x").mkdir()`);
  - the file effects the string match already stamped get their operation too
    (`open(p, "w")`, `os.remove`, `shutil.copy`, `os.path.exists` ...), and
    `json.dump(obj, f)` / `pickle.dump` write;
  - where the code spells it, a write's path is carried as `fsPath`, relative
    to the file that makes it: `<file>/../../dist/{name}.json` is `dist/...`
    two folders above, `<cwd>/data` a path relative to where it is run.
Never guessed: a name bound once to a `Path` and once to anything else is not
a `Path`; an attribute of anything but `self` (`rec.path`) is not followed,
nor a parameter whose callers are in other files.
"""

import re
from typing import Dict, List, Optional

import io_catalogue

PATH_VALUE = re.compile(r"^\s*(?:pathlib\.)?(?:Pure(?:Posix|Windows)?)?Path\s*\(|^\s*(?:pathlib\.)?Path\.(?:cwd|home)\s*\(")
# what a Path method gives back: another Path
PATH_TO_PATH = {"parent", "parents", "with_suffix", "with_name", "with_stem", "joinpath", "resolve",
                "absolute", "expanduser", "relative_to", "with_segments"}
WRITES = {"write_text", "write_bytes", "mkdir", "touch", "rename", "replace", "symlink_to",
          "hardlink_to", "chmod", "lchmod"}
DELETES = {"unlink", "rmdir"}
READS = {"read_text", "read_bytes", "exists", "is_file", "is_dir", "stat", "lstat", "iterdir",
         "glob", "rglob", "samefile", "is_symlink", "readlink", "owner", "group"}
# the string match's own fs stamps, by callee
OS_WRITES = re.compile(r"^(os\.(makedirs|mkdir|rename|replace|symlink|link|truncate|chmod|utime)|shutil\.(copy\w*|move|make_archive|unpack_archive|chown))$")
OS_DELETES = re.compile(r"^(os\.(remove|unlink|rmdir|removedirs)|shutil\.rmtree)$")
DUMPS = re.compile(r"^(json|pickle|marshal|yaml|toml|tomli_w)\.(dump|safe_dump|dump_all)$")
WRITE_MODE = re.compile(r"""^\s*(?:mode\s*=\s*)?[rbu]?["'][^"']*[wax+][^"']*["']\s*$""")


def _close_paren(t: str, open_at: int) -> int:
    """The index of the `)` that closes the `(` at open_at (or len(t))."""
    depth, quote = 0, ""
    for i in range(open_at, len(t)):
        ch = t[i]
        if quote:
            if ch == quote:
                quote = ""
            continue
        if ch in "'\"":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return i
    return len(t)


def _args_from_preview(preview: str, callee: str) -> List[str]:
    """`with p.open("w") as f` keeps only its preview: the call's own arguments, read from it."""
    at = preview.find("(")
    if at < 0:
        return []
    inner = preview[at + 1:_close_paren(preview, at)]
    out, depth, quote, cur = [], 0, "", ""
    for ch in inner:
        if quote:
            cur += ch
            if ch == quote:
                quote = ""
            continue
        if ch in "'\"":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif ch == "," and depth == 0:
            out.append(cur.strip()); cur = ""; continue
        cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out


def _scope_of(node: dict, by_id: Dict[str, dict]) -> Optional[str]:
    p = by_id.get(node.get("parentId") or "")
    while p is not None and p.get("type") != "function_def":
        p = by_id.get(p.get("parentId") or "")
    return p["id"] if p is not None else None


def _split_ternary(t: str) -> Optional[List[str]]:
    """`a if c else b` at the top level → [a, b]; None otherwise."""
    depth, quote, at_if = 0, "", -1
    for i, ch in enumerate(t):
        if quote:
            if ch == quote:
                quote = ""
            continue
        if ch in "'\"":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif depth == 0 and t.startswith(" if ", i) and at_if < 0:
            at_if = i
        elif depth == 0 and at_if >= 0 and t.startswith(" else ", i):
            return [t[:at_if], t[i + 6:]]
    return None


def _annot_is_path(text: str) -> bool:
    t = text.strip().strip("'\"")
    return bool(re.fullmatch(r"(?:Optional\[)?\s*(?:pathlib\.)?Path\s*\]?(?:\s*\|\s*None)?|None\s*\|\s*(?:pathlib\.)?Path", t))


def stamp_receiver_effects(nodes: List[dict]) -> None:
    """Stamp `effectKind: "fs"`, `effectOp` and `fsPath` on the file effects
    the receiver's type decides; give the stamped ones their operation."""
    by_id = {n["id"]: n for n in nodes}
    scope_of = {n["id"]: _scope_of(n, by_id) for n in nodes}
    aliases = io_catalogue.import_aliases(nodes)
    fns = {n["id"]: n for n in nodes if n.get("type") == "function_def"}
    path_returning = {n.get("name") for n in fns.values() if n.get("returns") and _annot_is_path(str(n["returns"]))}

    # every binding of a name per scope: its value text, or a loop / a parameter
    bindings: Dict[Optional[str], Dict[str, List[str]]] = {}
    for n in nodes:
        s = scope_of[n["id"]]
        if n.get("type") == "assignment" and n.get("name") and re.fullmatch(r"[A-Za-z_]\w*", n["name"]):
            text = n.get("preview") or ""
            if n.get("annotation") and _annot_is_path(str(n["annotation"])):
                text = "Path()"
            bindings.setdefault(s, {}).setdefault(n["name"], []).append(text)
        elif n.get("type") in ("for_loop", "comprehension") and isinstance(n.get("target"), str) and re.fullmatch(r"[A-Za-z_]\w*", n["target"]):
            bindings.setdefault(s, {}).setdefault(n["target"], []).append(f"<for>{n.get('iterName') or ''}")
    # 2026-10-30: `self.root = Path(...)` in a method: the attribute is a Path
    # in every method of the class when every assignment to it says so
    cls_of = {fid: fn["parentId"] for fid, fn in fns.items()
              if by_id.get(fn.get("parentId") or "", {}).get("type") == "class_def"}
    # and `self.outdir()`: a method of the class annotated, or found, to return one
    methods_returning: Dict[str, set] = {}
    for fid, cls in cls_of.items():
        if fns[fid].get("returns") and _annot_is_path(str(fns[fid]["returns"])):
            methods_returning.setdefault(cls, set()).add(fns[fid].get("name"))
    attr_bindings: Dict[str, Dict[str, List[tuple]]] = {}
    for n in nodes:
        m = re.fullmatch(r"self\.([A-Za-z_]\w*)", n.get("name") or "") if n.get("type") == "assignment" else None
        if m and not n.get("augmented") and scope_of[n["id"]] in cls_of:
            attr_bindings.setdefault(cls_of[scope_of[n["id"]]], {}).setdefault(n["name"], []).append((scope_of[n["id"]], n.get("preview") or ""))
    for fid, fn in fns.items():
        annots = fn.get("paramTypes") or {}
        # every parameter shadows a module name of the same spelling; an
        # unannotated one is a Path only if its callers agree (below)
        for raw in fn.get("params") or []:
            p = str(raw).split("=")[0].strip().lstrip("*")
            if p and p not in annots:
                bindings.setdefault(fid, {}).setdefault(p, []).append("<param>")
        for p, annot in annots.items():
            bindings.setdefault(fid, {}).setdefault(p, []).append("Path()" if _annot_is_path(str(annot)) else "<param>")

    types: Dict[Optional[str], Dict[str, str]] = {}
    paths: Dict[Optional[str], Dict[str, str]] = {}

    def lookup(scope: Optional[str], name: str):
        if name.startswith("self."):
            cls = cls_of.get(scope or "")
            return (types.get(cls, {}).get(name), paths.get(cls, {}).get(name)) if cls else (None, None)
        own = bindings.get(scope, {})
        if name in own or scope is None:
            return types.get(scope, {}).get(name), paths.get(scope, {}).get(name)
        return types.get(None, {}).get(name), paths.get(None, {}).get(name)

    def chain(scope: Optional[str], text: str):
        """(is_path, its path text) of an expression: a Path value, or a name / call / chain on one."""
        t = text.strip()
        if t.startswith("(") and _close_paren(t, 0) == len(t) - 1:
            t = t[1:-1].strip()
        arms = _split_ternary(t)
        if arms:
            a, b = chain(scope, arms[0]), chain(scope, arms[1])
            return a[0] and b[0], a[1] if a[1] == b[1] else None
        if PATH_VALUE.match(t):
            open_at = t.index("(")
            close = _close_paren(t, open_at)
            inner = t[open_at + 1:close].strip()
            named = re.fullmatch(r"[A-Za-z_]\w*", inner)
            if not inner and not re.search(r"Path\.(cwd|home)", t[:open_at]):
                return True, None  # a parameter annotated Path: a Path, its value unknown
            # 2026-10-30: `Path(sys.argv[1] if len(sys.argv) > 1 else ".")`, a
            # folder given on the command line: its default says where it is
            dflt = re.search(r"""(?:\belse|\bor)\s+([rbuRBU]?["'][^"']*["'])\s*$""", inner)
            if dflt and lit(dflt.group(1)) is not None:
                return True, follow(scope, lit(dflt.group(1)), t[close + 1:])
            base = "<cwd>" if re.search(r"Path\.cwd", t[:open_at]) else "<home>" if re.search(r"Path\.home", t[:open_at]) else \
                "<file>" if inner == "__file__" else lit(inner) if lit(inner) is not None else \
                (lookup(scope, inner)[1] if named and lookup(scope, inner)[0] == "Path" else None) or f"{{{inner}}}"
            return True, follow(scope, base, t[close + 1:])
        m = re.match(r"^([A-Za-z_]\w*)\s*\(", t)
        if m and m.group(1) in path_returning:
            return True, None
        m = re.match(r"^self\.([A-Za-z_]\w*)\s*\(", t)
        if m and m.group(1) in methods_returning.get(cls_of.get(scope or "", ""), set()):
            return True, None
        m = re.match(r"^((?:self\.)?[A-Za-z_]\w*)(.*)$", t, re.S)
        if m:
            ty, pv = lookup(scope, m.group(1))
            if ty == "Path":
                return True, follow(scope, pv, m.group(2))
        # 2026-11-03: `X / "a"` is a Path whatever X is (a `/` with a string
        # literal is only ever a path join): a name another module defines
        # (`DATA / "bars"`, `SP.DATA / "x"`) is `{DATA}`, followed to where it
        # is defined by src/server/py_file_ops.ts
        m = re.match(r"""^((?:self\.)?[A-Za-z_][\w.]*)(\s*/\s*[rbuRBUfF]{0,2}["'].*)$""", t, re.S)
        if m:
            return True, follow(scope, f"{{{m.group(1)}}}", m.group(2))
        return False, None

    def lit(s: str) -> Optional[str]:
        """A string literal's text (an f-string keeps its holes as `{name}`)."""
        mm = re.fullmatch(r"""\s*([rbuRBUfF]{0,2})["']([^"']*)["']\s*""", s or "")
        if mm is None:
            return None
        v = mm.group(2)
        if "f" in mm.group(1).lower():
            v = re.sub(r"\{([^}]*)\}", lambda g: "{" + (g.group(1).strip() if re.fullmatch(r"\s*[A-Za-z_]\w*\s*", g.group(1)) else "") + "}", v)
        # 2026-11-03: `./x` loses its `./`; `.data` keeps its dot (it read as `data`)
        v = "" if v == "." else re.sub(r"^\./", "", v) if v not in ("", "/") else v
        return v if v.startswith("/") else (f"<cwd>/{v}" if v else "<cwd>")

    def follow(scope: Optional[str], base: Optional[str], rest: str) -> Optional[str]:
        """Apply `.parent`, `/ "x"`, `.joinpath("x")`, `.resolve()` ... to a path text."""
        if base is None:
            return None
        cur, r = base, rest
        for _ in range(12):
            r = r.lstrip()
            if not r:
                return cur
            mm = re.match(r"^\.(resolve|absolute|expanduser)\s*\(\s*\)", r)
            if mm:
                r = r[mm.end():]; continue
            mm = re.match(r"^\.parent\b(?!s)", r)
            if mm:
                cur = f"{cur}/.."; r = r[mm.end():]; continue
            # 2026-10-30: `.parents[2]` is three folders up
            mm = re.match(r"^\.parents\s*\[\s*(\d+)\s*\]", r)
            if mm:
                cur = cur + "/.." * (int(mm.group(1)) + 1); r = r[mm.end():]; continue
            mm = re.match(r"""^/\s*([rbuRBUfF]{0,2}["'][^"']*["']|[A-Za-z_]\w*)""", r)
            if mm:
                seg = mm.group(1)
                v = lit(seg)
                cur = f"{cur}/{v[len('<cwd>/'):] if v and v.startswith('<cwd>/') else (v or '{' + seg + '}')}"
                r = r[mm.end():]; continue
            mm = re.match(r"""^\.joinpath\(\s*([^)]*)\)""", r)
            if mm:
                for seg in [x.strip() for x in mm.group(1).split(",") if x.strip()]:
                    v = lit(seg)
                    cur = f"{cur}/{v[len('<cwd>/'):] if v and v.startswith('<cwd>/') else (v or '{' + seg + '}')}"
                r = r[mm.end():]; continue
            mm = re.match(r"""^\.with_suffix\(\s*["']([^"']*)["']\s*\)""", r)
            if mm:
                cur = re.sub(r"\.[^/.{}]+$", "", cur) + mm.group(1); r = r[mm.end():]; continue
            return cur  # a method that is not a path step: stop here
        return cur

    # an unannotated parameter is a Path when every call of its function in
    # this file passes one at its position (no call: not known)
    fn_by_name = {fn.get("name"): fid for fid, fn in fns.items() if fn.get("name") and not by_id.get(fn.get("parentId") or "", {}).get("type") == "class_def"}
    calls_of: Dict[str, List[dict]] = {}
    for n in nodes:
        c = n.get("funcName") or n.get("callTarget") or ""
        if c in fn_by_name:
            calls_of.setdefault(c, []).append(n)

    def param_from_callers() -> bool:
        moved = False
        for name, fid in fn_by_name.items():
            fn = fns[fid]
            annotated = set((fn.get("paramTypes") or {}).keys())
            plist = [str(p).split("=")[0].strip().lstrip("*") for p in (fn.get("params") or [])]
            for i, p in enumerate(plist):
                if not p or p in annotated or p in ("self", "cls") or types.get(fid, {}).get(p) == "Path":
                    continue
                sites = calls_of.get(name, [])
                if not sites:
                    continue
                ok = True
                for s in sites:
                    a = (s.get("args") or _args_from_preview(s.get("preview") or "", name))
                    if i >= len(a) or "=" in a[i].split("(")[0] or not chain(scope_of[s["id"]], a[i])[0]:
                        ok = False
                        break
                if ok:
                    types.setdefault(fid, {})[p] = "Path"
                    bindings.setdefault(fid, {})[p] = ["Path()"]
                    moved = True
        return moved

    # an unannotated function of this file returns a Path when every return
    # in it gives one (a bare `return`, or one None, and it does not)
    returns_of: Dict[str, List[dict]] = {}
    for n in nodes:
        if n.get("type") == "return_stmt" and scope_of[n["id"]] in fns:
            returns_of.setdefault(scope_of[n["id"]], []).append(n)

    def returns_from_bodies() -> bool:
        moved = False
        for name, fid in fn_by_name.items():
            rets = returns_of.get(fid, [])
            if name in path_returning or not rets:
                continue
            if all(r.get("value") and chain(fid, r["value"])[0] for r in rets):
                path_returning.add(name)
                moved = True
        for fid, cls in cls_of.items():
            name, rets = fns[fid].get("name"), returns_of.get(fid, [])
            if not name or not rets or name in methods_returning.get(cls, set()):
                continue
            if all(r.get("value") and chain(fid, r["value"])[0] for r in rets):
                methods_returning.setdefault(cls, set()).add(name)
                moved = True
        return moved

    def loop_target(scope: Optional[str], it: str, name: str):
        """A `for` target over a Path's .glob() / .rglob() / .iterdir(), inside
        sorted() / list() / reversed() / tuple() too."""
        it = it.strip()
        for _ in range(3):
            mm = re.fullmatch(r"(?:sorted|list|reversed|tuple|set)\((.*)\)", it, re.S)
            if not mm:
                break
            inner = _args_from_preview(f"x({mm.group(1)})", "x")
            it = inner[0] if inner else ""
        mm = re.fullmatch(r"(.+?)\s*\.\s*(?:glob|rglob|iterdir)\s*\(.*\)", it, re.S)
        if not mm:
            return False, None
        ok, pv = chain(scope, mm.group(1))
        return ok, (pv + "/{" + name + "}") if ok and pv else None

    def settle(key, name: str, verdicts: list) -> bool:
        is_path = bool(verdicts) and all(v[0] for v in verdicts)
        pv = verdicts[0][1] if is_path and len({v[1] for v in verdicts}) == 1 else None
        moved = False
        if is_path and types.get(key, {}).get(name) != "Path":
            types.setdefault(key, {})[name] = "Path"; moved = True
        if is_path and pv and paths.get(key, {}).get(name) != pv:
            paths.setdefault(key, {})[name] = pv; moved = True
        return moved

    # a fixed point: a binding may be a Path because another one is
    for _ in range(8):
        changed = param_from_callers() | returns_from_bodies()
        for scope, names in bindings.items():
            for name, texts in names.items():
                verdicts = []
                for text in texts:
                    if text == "<param>":
                        verdicts.append((False, None))
                    elif text.startswith("<for>"):
                        verdicts.append(loop_target(scope, text[5:], name))
                    else:
                        verdicts.append(chain(scope, text))
                changed |= settle(scope, name, verdicts)
        for cls, attrs in attr_bindings.items():
            for name, sites in attrs.items():
                changed |= settle(cls, name, [chain(s, text) for s, text in sites])
        if not changed:
            break

    for n in nodes:
        callee = n.get("funcName") or n.get("callTarget") or ""
        if not callee or n.get("type") not in ("call", "assignment", "return_stmt", "with_item", "expression"):
            continue
        scope = scope_of[n["id"]]
        args = n.get("args") or _args_from_preview(n.get("preview") or "", callee)
        # 1. what the string match already stamped: its operation
        if n.get("effectKind") == "fs" and not n.get("effectOp"):
            if callee == "open" or callee.endswith(".open"):
                n["effectOp"] = "write" if len(args) > 1 and any(WRITE_MODE.match(a) for a in args[1:3]) else "read"
            elif OS_WRITES.match(callee):
                n["effectOp"] = "write"
            elif OS_DELETES.match(callee):
                n["effectOp"] = "delete"
            else:
                meth = callee.rsplit(".", 1)[-1]
                n["effectOp"] = "write" if meth in WRITES or meth.startswith("write_") else "delete" if meth in DELETES else "read"
            # 2026-10-30: a Path built in place (`Path("data/x.json").write_text(…)`):
            # the parser keeps its text, and its literal is the path
            rt = n.get("receiverText")
            if rt and not n.get("fsPath"):
                ok, pv = chain(scope, rt)
                if ok and pv:
                    n["fsPath"] = pv
            continue
        if n.get("effectKind"):
            continue
        # 2. a dump into a file object writes
        if DUMPS.match(callee) and len(args) >= 2:
            n["effectKind"], n["effectOp"] = "fs", "write"
            continue
        # 2026-11-03: a library call the I/O catalogue knows (io_catalogue.py):
        # `pd.read_parquet(p)`, `df.to_parquet(p)`, `np.save(p, a)`
        row = io_catalogue.match(callee, aliases)
        op = io_catalogue.op_of(row, args) if row else None
        if op:
            n["effectKind"], n["effectOp"] = "fs", op
            arg = args[row["path"]] if isinstance(row.get("path"), int) else ""
            ok, pv = chain(scope, arg) if arg else (False, None)
            pv = pv if ok else lit(arg) if arg else None
            if pv:
                n["fsPath"] = pv
            continue
        # 3. a method on a Path receiver: a name, `self.<attr>`, or an
        #    expression the parser kept as text (`(root / "x").mkdir()`)
        head = r"^(\?|(?:self\.)?[A-Za-z_]\w*)"
        mm = re.match(head + r"((?:\.(?:" + "|".join(sorted(PATH_TO_PATH)) + r")(?:\(\))?)*)\.([A-Za-z_]\w*)$", callee)
        if not mm:
            continue
        if mm.group(1) == "?":
            # a return / assignment keeps its whole text: its `( … )` head
            text = n.get("receiverText") or ""
            whole = (n.get("value") or n.get("preview") or "").strip()
            if not text and whole.startswith("("):
                text = whole[:_close_paren(whole, 0) + 1]
            ok, pv = chain(scope, text) if text else (False, None)
            ty = "Path" if ok else None
        else:
            ty, pv = lookup(scope, mm.group(1))
        if ty != "Path":
            continue
        meth = mm.group(3)
        if meth == "open":
            op = "write" if args and any(WRITE_MODE.match(a) for a in args[:2]) else "read"
        elif meth in WRITES:
            op = "write"
        elif meth in DELETES:
            op = "delete"
        elif meth in READS:
            op = "read"
        else:
            continue
        n["effectKind"], n["effectOp"], n["receiverType"] = "fs", op, "pathlib.Path"
        if pv:
            steps = mm.group(2).replace("()", "")
            n["fsPath"] = follow(scope, pv, steps) if steps else pv
    # 2026-11-03: a module-level Path constant says where it points
    # (`ROOT = Path(__file__).resolve().parents[1]`), so a file that imports
    # it can follow a path built on it (src/server/py_file_ops.ts)
    for n in nodes:
        if n.get("type") == "assignment" and not n.get("parentId") and n.get("name") in paths.get(None, {}):
            pv = paths[None][n["name"]]
            if pv and types.get(None, {}).get(n["name"]) == "Path":
                n["pathValue"] = pv
