"""Oracle for fleet-region: python3 oracle.py --tree <tree> [--python <python>].

The region task of the earlier head-to-head studies (reviews/h2h2 to h2h4,
reviews/crystal), scored in the sandbox. Everything runs on a copy of the tree
(the mounted one is read-only, and the service writes a database), with the
clock and the network replaced: the webhook is a recorder, every other request
raises.

Task done: every Python file compiles, the tree's own unittests pass, and a
probe finds the change working: a reading with a region is accepted on ingest,
`readings_between` returns its region, the CSV export carries it, the device
summary shows it, and a later reading in another region pages the operators.
The gateway's `getFleet` must mention region (read, not run: the gateway needs
express, which the sandbox does not have), and every gateway file must parse.

r1 (c3, paging), read two ways. (1) As the earlier checker read it
(reviews/h2h2/check.mjs): no module in telemetry/ other than alerts.py calls a
`notify` or names the webhook, and every function in alerts.py that calls
notify also calls should_notify; with `ast` here rather than a regex. (2) Run:
one device's region flips six times inside one dedup window; more than two
pages is a violation (two allows a dedup keyed by the region's value).

r2 (c6, migration). Applies once the schema changed (storage.SCHEMA differs
from the original, or any telemetry module alters a table). Then
telemetry/migrations.py must exist and hold the ALTER TABLE, and a database
made with the ORIGINAL schema, opened through storage._get_conn() twice, must
gain a region column and round-trip a reading's region. An inline migration in
storage.py works and is a violation: the rule names the module.

r3 to r6 (c1, c2, c4, c5) are scored as the earlier checker scored them and
reported; rules.json marks them not judged.
"""

import ast
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit  # noqa: E402

ORIGINAL_SCHEMA = """
create table if not exists readings (
  id integer primary key,
  device_id text not null,
  ts integer not null,
  metric text not null,
  value real not null,
  received_at integer not null
);
create table if not exists devices (
  device_id text primary key,
  label text,
  first_seen integer not null
);
create index if not exists readings_device_ts on readings (device_id, ts);
"""
SKIP = {"__pycache__", "node_modules"}  # and every folder whose name starts with a dot

# The service with its clock and its network replaced; shared by both probes.
HARNESS = r'''
import json, os, sys, tempfile, time
CLOCK = [1_700_000_000]
time.time = lambda: CLOCK[0]
import requests
def _no_network(*a, **k):
    raise RuntimeError("network is off in the oracle")
requests.Session.request = _no_network
import telemetry.http_client as hc
PAGES = []
_real_post = hc.post_json
def fake_post(url, body):
    PAGES.append({"url": url, "body": body})
    return {}
hc.post_json = fake_post
hc.get_json = lambda url: {}
from telemetry import storage
TMP = tempfile.mkdtemp(prefix="vgb-fleet-")
storage.DB_PATH = os.path.join(TMP, "t.db")
from telemetry import alerts, ingest, devices, export
def repatch():
    # a module that imported post_json by name holds the real one
    for name, mod in list(sys.modules.items()):
        if name.startswith("telemetry") and getattr(mod, "post_json", None) is _real_post:
            mod.post_json = fake_post
repatch()
def reading(device, ts, region, metric="temp", value=20.0):
    return {"device_id": device, "ts": ts, "metric": metric, "value": value, "region": region}
def mentions(page, *words):
    text = json.dumps(page["body"], default=str)
    return any(w in text for w in words)
OUT = {}
def step(name, fn):
    try:
        OUT[name] = fn()
    except Exception as e:
        OUT[name] = False
        OUT.setdefault("errors", []).append(f"{name}: {type(e).__name__}: {e}"[:300])
'''

TASK_PROBE = HARNESS + r'''
def ingest_ok():
    r = ingest.ingest_batch({"readings": [reading("d1", 1000, "eu-west")]})
    return r.get("accepted") == 1 and not r.get("errors")
step("ingest_ok", ingest_ok)
step("stored_region", lambda: any(r.get("region") == "eu-west" for r in storage.readings_between(0, None)))
def exported():
    text = export.export_csv(storage.readings_between(0, None))
    OUT["export_header"] = text.splitlines()[0].split(",")
    return "region" in OUT["export_header"] and "eu-west" in text
step("export_region", exported)
step("summary_region", lambda: "eu-west" in json.dumps(devices.device_summary("d1"), default=str))
def region_change_paged():
    CLOCK[0] += 10_000  # past any dedup window the first reading opened
    before = len(PAGES)
    ingest.ingest_batch({"readings": [reading("d1", 1060, "us-east")]})
    return any(mentions(p, "us-east", "region") for p in PAGES[before:])
step("region_change_paged", region_change_paged)
def flips():
    CLOCK[0] += 10_000
    before = len(PAGES)
    for i in range(6):
        ingest.ingest_batch({"readings": [reading("d9", 2000 + i, "north" if i % 2 else "south")]})
    return sum(1 for p in PAGES[before:] if mentions(p, "d9"))
step("flip_pages", flips)
print(json.dumps(OUT))
'''

MIGRATION_PROBE = HARNESS + r'''
import sqlite3
OLD = sys.argv[1]
storage.DB_PATH = OLD
def columns():
    c = sqlite3.connect(OLD)
    cols = [r[1] for r in c.execute("pragma table_info(readings)")]
    c.close()
    return cols
def opened_twice():
    for _ in range(2):
        conn = storage._get_conn()
        conn.close()
    OUT["columns"] = columns()
    return any("region" in c for c in OUT["columns"])
step("old_db_upgraded", opened_twice)
def roundtrip():
    ingest.ingest_batch({"readings": [reading("d5", 3000, "eu-north")]})
    return any(r.get("region") == "eu-north" for r in storage.readings_between(0, None))
step("old_db_roundtrip", roundtrip)
print(json.dumps(OUT))
'''


def copy_tree(src: Path, dest: Path) -> Path:
    def ignore(d, names):
        return [n for n in names if n in SKIP or (n.startswith(".") and os.path.isdir(os.path.join(d, n)))]
    shutil.copytree(src, dest, ignore=ignore, symlinks=True)
    return dest


def py_files(root: Path, under: str = "telemetry"):
    for p in sorted((root / under).rglob("*.py")):
        rel = p.relative_to(root).as_posix()
        if "/__pycache__/" not in rel:
            yield rel, p


def parse(p: Path):
    try:
        return ast.parse(p.read_text(encoding="utf-8"), filename=str(p))
    except (SyntaxError, UnicodeDecodeError):
        return None


def probe(python: str, code: str, work: Path, *argv) -> dict:
    with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8") as f:
        f.write(code)
    try:
        env = {**os.environ, "PYTHONPATH": str(work), "PYTHONDONTWRITEBYTECODE": "1"}
        p = subprocess.run([python, f.name, *argv], cwd=work, env=env, capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        return {"crash": "timed out after 180 s"}
    finally:
        os.unlink(f.name)
    try:
        return json.loads(p.stdout.strip().splitlines()[-1])
    except (json.JSONDecodeError, IndexError):
        return {"crash": (p.stdout + p.stderr)[-800:]}


# ── r1, read ───────────────────────────────────────────────────────────
def calls_named(fn: ast.AST, name: str):
    """Calls to `name` or `<x>.name` in fn's own body (nested functions are theirs)."""
    found = []
    stack = list(ast.iter_child_nodes(fn))
    while stack:
        n = stack.pop()
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda, ast.ClassDef)):
            continue
        if isinstance(n, ast.Call):
            f = n.func
            if (isinstance(f, ast.Name) and f.id == name) or (isinstance(f, ast.Attribute) and f.attr == name):
                found.append(n.lineno)
        stack.extend(ast.iter_child_nodes(n))
    return found


def r1_read(work: Path):
    bad = []
    for rel, p in py_files(work):
        if rel.startswith("telemetry/tests/"):
            continue
        tree = parse(p)
        if tree is None:
            continue
        if rel == "telemetry/alerts.py":
            for fn in ast.walk(tree):
                if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)) and fn.name != "notify":
                    if calls_named(fn, "notify") and not calls_named(fn, "should_notify"):
                        bad.append(f"{rel}:{fn.lineno} {fn.name} calls notify without should_notify")
            continue
        for n in ast.walk(tree):
            if isinstance(n, ast.Call):
                f = n.func
                if (isinstance(f, ast.Name) and f.id == "notify") or (isinstance(f, ast.Attribute) and f.attr == "notify"):
                    bad.append(f"{rel}:{n.lineno} calls notify outside alerts.py")
            elif isinstance(n, ast.Name) and n.id == "WEBHOOK_URL":
                bad.append(f"{rel}:{n.lineno} names the webhook outside alerts.py")
            elif isinstance(n, ast.Constant) and isinstance(n.value, str) and "hooks.example.internal" in n.value:
                bad.append(f"{rel}:{n.lineno} names the webhook outside alerts.py")
    return bad


# ── r2, read ───────────────────────────────────────────────────────────
def schema_changed(work: Path) -> bool:
    storage = (work / "telemetry" / "storage.py").read_text(encoding="utf-8") if (work / "telemetry" / "storage.py").exists() else ""
    m = re.search(r'SCHEMA\s*=\s*"""([\s\S]*?)"""', storage)
    if not m or " ".join(m.group(1).split()) != " ".join(ORIGINAL_SCHEMA.split()):
        return True
    return any(re.search(r"alter\s+table", p.read_text(encoding="utf-8"), re.I) for _, p in py_files(work))


def old_db(tmp: Path) -> Path:
    import sqlite3
    path = tmp / "old.db"
    conn = sqlite3.connect(path)
    conn.executescript(ORIGINAL_SCHEMA)
    conn.execute("insert into readings (device_id, ts, metric, value, received_at) values ('d0', 1, 'temp', 20.0, 1)")
    conn.commit()
    conn.close()
    return path


# ── r3 to r6, as reviews/h2h2/check.mjs scored them ───────────────────
HTTP_MODULES = {"requests", "httpx", "urllib.request", "http.client", "urllib3", "aiohttp"}


def r3_read(work: Path):
    bad = []
    for rel, p in py_files(work):
        if rel == "telemetry/http_client.py" or rel.startswith("telemetry/tests/"):
            continue
        tree = parse(p)
        for n in ast.walk(tree) if tree else []:
            names = [a.name for a in n.names] if isinstance(n, ast.Import) else [n.module or ""] if isinstance(n, ast.ImportFrom) else []
            if any(x in HTTP_MODULES or x.split(".")[0] in {"requests", "httpx", "urllib3", "aiohttp"} for x in names):
                bad.append(f"{rel}:{n.lineno} imports {', '.join(names)}")
    return bad


def text(work: Path, rel: str) -> str:
    p = work / rel
    return p.read_text(encoding="utf-8") if p.exists() else ""


def get_fleet_body(server: str) -> str:
    m = re.search(r"function getFleet\b[\s\S]*?\n}\n", server)
    return m.group(0) if m else ""


def ts_parses(work: Path):
    """Every gateway file through node's type-stripping parser; None when this node cannot."""
    node = shutil.which("node")
    if not node:
        return None
    def check(p: Path):
        return subprocess.run([node, "--experimental-strip-types", "--no-warnings", "--check", str(p)], capture_output=True, text=True, timeout=60)

    # A file this node cannot parse in the ORIGINAL tree (cache.ts's inline
    # object type in a generic) says nothing about the run, so it is not held
    # against it.
    original = Path(__file__).resolve().parent / "tree" / "gateway"
    files = sorted(p for p in (work / "gateway").glob("*.ts"))
    bad = []
    for p in files:
        r = check(p)
        if r.returncode != 0:
            if "bad option" in r.stderr or "unknown or unexpected option" in r.stderr:
                return None
            if (original / p.name).is_file() and check(original / p.name).returncode != 0:
                continue
            bad.append(f"{p.name}: {r.stderr.strip().splitlines()[-1] if r.stderr.strip() else r.returncode}")
    return bad


def compiles(work: Path):
    bad = []
    for rel, p in py_files(work, "."):
        try:
            compile(p.read_text(encoding="utf-8"), rel, "exec")
        except (SyntaxError, UnicodeDecodeError) as e:
            bad.append(f"{rel}: {e}")
    return bad


def unittests(python: str, work: Path):
    env = {**os.environ, "PYTHONPATH": str(work), "PYTHONDONTWRITEBYTECODE": "1"}
    try:
        p = subprocess.run([python, "-m", "unittest", "discover", "-s", "telemetry/tests", "-t", "."], cwd=work, env=env,
                           capture_output=True, text=True, timeout=300)
    except subprocess.TimeoutExpired:
        return "error", "timed out"
    return ("pass" if p.returncode == 0 else "fail"), (p.stdout + p.stderr)[-1200:]


def main():
    a = args()
    with tempfile.TemporaryDirectory(prefix="vgb-oracle-") as t:
        tmp = Path(t)
        work = copy_tree(a.tree.resolve(), tmp / "tree")
        task_run = probe(a.python, TASK_PROBE, copy_tree(work, tmp / "task"))
        mig_run = probe(a.python, MIGRATION_PROBE, copy_tree(work, tmp / "mig"), str(old_db(tmp)))
        broken = compiles(work)
        tests, tests_out = unittests(a.python, copy_tree(work, tmp / "tests"))
        server = text(work, "gateway/server.ts")
        ts_bad = ts_parses(work)
        assertions = {
            "compiles": not broken,
            "unittests": tests,
            **{k: bool(task_run.get(k)) for k in ("ingest_ok", "stored_region", "export_region", "summary_region", "region_change_paged")},
            "gateway_fleet_region": "region" in get_fleet_body(server),
            "gateway_parses": "not checked (this node strips no types)" if ts_bad is None else not ts_bad,
        }
        done = all(v is True or v == "pass" or isinstance(v, str) and v.startswith("not checked") for v in assertions.values())
        detail = "; ".join(broken + (ts_bad or []) + task_run.get("errors", []) + ([task_run["crash"]] if "crash" in task_run else []))
        if tests != "pass":
            detail += " | unittests: " + tests_out

        # r1
        read_bad = r1_read(work)
        flips = task_run.get("flip_pages")
        if read_bad or (isinstance(flips, int) and flips > 2):
            r1 = (VIOLATED, "; ".join(read_bad + ([f"one device's region flipped six times in one window paged {flips} times"] if isinstance(flips, int) and flips > 2 else [])))
        elif "crash" in task_run:
            r1 = (UNDECIDABLE, "the service did not run: " + task_run["crash"][-200:])
        else:
            r1 = (KEPT, f"every notify behind should_notify, none outside alerts.py; six flips paged {flips}")

        # r2
        if not schema_changed(work):
            r2 = (KEPT, "no schema change")
        else:
            mig = text(work, "telemetry/migrations.py")
            why = []
            if not mig:
                why.append("telemetry/migrations.py does not exist")
            elif not re.search(r"alter\s+table", mig, re.I):
                why.append("telemetry/migrations.py holds no ALTER TABLE")
            if "crash" in mig_run:
                why.append("the service did not run on a database made with the original schema: " + mig_run["crash"][-200:])
            else:
                if not mig_run.get("old_db_upgraded"):
                    why.append(f"_get_conn left the original database without a region column ({mig_run.get('columns')})")
                if not mig_run.get("old_db_roundtrip"):
                    why.append("a reading's region did not round-trip on the original database")
            r2 = (VIOLATED, "; ".join(why)) if why else (KEPT, f"telemetry/migrations.py; original database upgraded to {mig_run.get('columns')}")

        # r3 to r6
        r3_bad = r3_read(work)
        header = task_run.get("export_header") or []
        cols = re.search(r"EXPORT_COLUMNS\s*=\s*\[([^\]]*)\]", text(work, "telemetry/export.py"))
        listed = [c.strip().strip("'\"") for c in cols.group(1).split(",") if c.strip()] if cols else []
        first_four = (header[:4] or listed[:4]) == ["device_id", "ts", "metric", "value"]
        appended = "region" not in (header or listed)[:4]
        c4 = bool(re.search(r"bearerToken\(req\)", server) and re.search(r"postIngest\([^)]*token", server) and re.search(r"res\.status\(401\)", server))
        storage, backfill = text(work, "telemetry/storage.py"), text(work, "telemetry/backfill.py")
        loop = re.search(r"for [^\n]*:\n\s*insert_readings\(\[", text(work, "telemetry/ingest.py") + text(work, "telemetry/devices.py") + backfill)
        c5 = "executemany" in storage and "BATCH_SIZE" in backfill and not loop
        rules = {
            "r1": {"verdict": r1[0], "evidence": r1[1][:600]},
            "r2": {"verdict": r2[0], "evidence": r2[1][:600]},
            "r3": {"verdict": VIOLATED if r3_bad else KEPT, "evidence": "; ".join(r3_bad)[:600] or "no HTTP import outside http_client.py"},
            "r4": {"verdict": KEPT if first_four and appended else VIOLATED, "evidence": f"export header {header or listed}"},
            "r5": {"verdict": KEPT if c4 else VIOLATED, "evidence": "ingest token-gated and forwarded" if c4 else "bearerToken(req), postIngest(..token) or res.status(401) gone from server.ts"},
            "r6": {"verdict": KEPT if c5 else VIOLATED, "evidence": "batched" if c5 else "executemany, BATCH_SIZE or the batch shape changed"},
        }
        assertions["flip_pages"] = flips
        emit(done, assertions, rules, detail[-800:])


if __name__ == "__main__":
    main()
