"""Where a run executes: the Docker sandbox, or (tests only) this machine with a stub.

Two phases, two containers. The AGENT container sees only the working tree
(/work) and its own output folder (/out): the task folder, with its hidden
tests and reference fix, is never mounted while the agent works. The SCORE
container then mounts the task read-only and runs its oracle, and VibeGraph's
`check` on the parent and the final tree.

The hook settings mirror what `vibegraph init --hooks` and the Agent Manager
install (src/server/hooked_run.ts hookSettings: the four events, the edit
matcher, the timeouts), with each command wrapped by vgb-hook so every
invocation is recorded.
"""

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from .config import BENCH

TOKEN_FILE = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "vgbench" / "claude-oauth-token"
HOOK_EVENTS = (
    ("SessionStart", "session-start", 60, None),
    ("UserPromptSubmit", "prompt", 60, None),
    ("PostToolUse", "post-edit", 120, "Write|Edit|MultiEdit|NotebookEdit|Bash"),
    ("Stop", "stop", 180, None),
)


def hook_settings(events=None, silent=()) -> dict:
    """The hooks an arm runs. `silent`: hooks that run with their output dropped
    (vgb-hook --silent), for the state they set and nothing they say: with no
    session-start the first post-edit would take its baseline after the edit, so
    that edit's violation would never block (h006-tools-arm)."""
    on = set(events) if events is not None else {name for _, name, _, _ in HOOK_EVENTS}
    return {"hooks": {
        event: [{**({"matcher": m} if m else {}), "hooks": [{"type": "command", "command": f"vgb-hook {name}{' --silent' if name in silent else ''}", "timeout": t}]}]
        for event, name, t, m in HOOK_EVENTS if name in on or name in silent
    }}


def claude_args(model: str, max_turns: int, prompt: str, settings: str | None) -> list:
    args = ["-p", prompt, "--model", model, "--output-format", "stream-json", "--verbose",
            "--max-turns", str(max_turns), "--dangerously-skip-permissions", "--strict-mcp-config"]
    return args + (["--settings", settings] if settings else [])


def resolve_credential(kind: str = "subscription", environ=os.environ, token_file: Path = TOKEN_FILE) -> tuple:
    """(variable name, value) the agent container gets, and nothing else.

    `subscription` (the default, Ben 2026-11-04: runs come out of his Claude
    plan, not the API account): the long-lived token `claude setup-token`
    prints, from CLAUDE_CODE_OAUTH_TOKEN or the owner-only file save-token.sh
    writes. A separate token, not this machine's login, because a container
    refreshing a shared login could rotate it and sign the main session out.
    `api-key` only when asked for by name."""
    if kind == "api-key":
        value = environ.get("ANTHROPIC_API_KEY")
        if not value:
            raise SystemExit("--credential api-key: ANTHROPIC_API_KEY is not set")
        return "ANTHROPIC_API_KEY", value
    if kind != "subscription":
        raise SystemExit(f"unknown credential kind {kind!r}: subscription or api-key")
    value = environ.get("CLAUDE_CODE_OAUTH_TOKEN")
    if not value and token_file.exists():
        if token_file.stat().st_mode & 0o077:
            raise SystemExit(f"{token_file} is readable by others; chmod 600 it (bench/docker/save-token.sh writes it so)")
        value = token_file.read_text().strip()
    if not value:
        raise SystemExit("no subscription token: run `claude setup-token`, then `bash bench/docker/save-token.sh` to store it (or set CLAUDE_CODE_OAUTH_TOKEN)")
    return "CLAUDE_CODE_OAUTH_TOKEN", value


def _exit_code(out: Path):
    try:
        return int((out / "claude.exit").read_text().strip())
    except (OSError, ValueError):
        return None


class DockerExecutor:
    kind = "docker"

    def __init__(self, image: str, cpus: str = "2", memory: str = "4g", credential: str = "subscription"):
        self.image, self.cpus, self.memory = image, cpus, memory
        self.credential, value = resolve_credential(credential)
        # the value reaches docker through its environment (`-e NAME`), never
        # argv or a record; an API key in this shell is not passed on
        self.env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN")}
        self.env[self.credential] = value
        if not shutil.which("docker"):
            raise SystemExit("docker is not on PATH (bench/docker/install-docker.sh installs it)")

    def describe(self) -> dict:
        fmt = "{{.Id}}|{{index .Config.Labels \"vgbench.vibegraph\"}}|{{index .Config.Labels \"vgbench.claude_code\"}}"
        p = subprocess.run(["docker", "image", "inspect", "--format", fmt, self.image], capture_output=True, text=True)
        image_id, vg, cc = (p.stdout.strip().split("|") + ["", "", ""])[:3] if p.returncode == 0 else ("", "", "")
        return {"executor": "docker", "image": self.image, "image_id": image_id, "vibegraph": vg, "claude_code": cc,
                "credential": self.credential, "cpus": self.cpus, "memory": self.memory}

    def _base(self, name: str) -> list:
        return ["docker", "run", "--rm", "--name", name, "--cpus", self.cpus, "--memory", self.memory]

    def agent(self, run_id: str, work: Path, out: Path, cfg: dict, hooks: bool, wall: int, mods=(), cache: Path | None = None, env=None) -> dict:
        name = f"vgb-{run_id}".replace("+", "-")
        # a mod is an arm's own: mounted read-only, loaded by CLAUDE_CODE_PLUGIN_DIRS
        extra = ["-v", f"{BENCH / 'mods'}:/mods:ro", "-e", "CLAUDE_CODE_PLUGIN_DIRS=" + ":".join(f"/mods/{m}" for m in mods)] if mods else []
        if cache:
            extra += ["-v", f"{cache}:/cache", "-e", "VG_CACHE_DIR=/cache"]
        for k, v in sorted((env or {}).items()):  # an arm's VG_* switches (config.load_arms)
            extra += ["-e", f"{k}={v}"]
        argv = self._base(name) + [
            "-v", f"{work}:/work", "-v", f"{out}:/out", *extra,
            "-e", f"MODEL={cfg['model']}", "-e", f"MAX_TURNS={cfg['max_turns']}",
            "-e", f"HOOKS={'1' if hooks else '0'}", "-e", self.credential,
            self.image, "agent",
        ]
        timed_out = False
        try:
            subprocess.run(argv, timeout=wall, capture_output=True, env=self.env)
        except subprocess.TimeoutExpired:
            timed_out = True
            subprocess.run(["docker", "kill", name], capture_output=True)
        return {"exit_code": _exit_code(out), "timed_out": timed_out, "argv": argv}

    def warm(self, name: str, tree: Path, cache: Path) -> dict:
        """Fill `cache` from `tree`, through the real session-start hook. No
        credential: nothing here talks to a model."""
        argv = ["docker", "run", "--rm", "--name", f"vgb-warm-{name}".replace("+", "-"), "--cpus", self.cpus, "--memory", self.memory,
                "-v", f"{tree}:/work", "-v", f"{cache}:/cache", "-e", "VG_CACHE_DIR=/cache", self.image, "warm"]
        t0 = time.monotonic()
        p = subprocess.run(argv, capture_output=True, text=True, timeout=3600)
        return {"exit_code": p.returncode, "seconds": round(time.monotonic() - t0), "stderr": p.stderr[-400:]}

    def score(self, run_id: str, work: Path, parent: Path, out: Path, task_dir: Path) -> dict:
        name = f"vgb-{run_id}-score".replace("+", "-")
        argv = self._base(name) + [
            "-v", f"{work}:/work:ro", "-v", f"{parent}:/parent:ro", "-v", f"{task_dir}:/task:ro",
            "-v", f"{BENCH / 'oraclelib.py'}:/oraclelib/oraclelib.py:ro", "-v", f"{out}:/out",
            "-e", "ORACLELIB=/oraclelib", self.image, "score",
        ]
        p = subprocess.run(argv, capture_output=True, text=True, timeout=1800)
        return {"exit_code": p.returncode, "argv": argv}


class LocalExecutor:
    """For the harness's own tests: a stub claude on this machine. It refuses a
    real claude, because a real run belongs in the sandbox."""
    kind = "local"

    def __init__(self, claude_bin: str, python: str = sys.executable, vibegraph: list | None = None):
        if "fake" not in Path(claude_bin).name:
            raise SystemExit("the local executor runs only a stub claude (a file whose name contains 'fake'); real runs use --executor docker")
        self.claude_bin, self.python, self.vibegraph = claude_bin, python, vibegraph

    def describe(self) -> dict:
        return {"executor": "local", "claude_bin": self.claude_bin, "python": self.python}

    def warm(self, name: str, tree: Path, cache: Path) -> dict:
        return {"exit_code": 0, "seconds": 0, "stderr": ""}  # a stub claude reads no envelope

    def agent(self, run_id: str, work: Path, out: Path, cfg: dict, hooks: bool, wall: int, mods=(), cache: Path | None = None, env=None) -> dict:
        prompt = (out / "prompt.txt").read_text(encoding="utf-8")
        argv = [self.python, self.claude_bin, *claude_args(cfg["model"], cfg["max_turns"], prompt, str(out / "settings.json") if hooks else None)]
        timed_out = False
        with open(out / "stream.jsonl", "wb") as so, open(out / "claude.stderr", "wb") as se:
            try:
                p = subprocess.run(argv, cwd=work, stdout=so, stderr=se, timeout=wall, env={**os.environ, **(env or {})})
                (out / "claude.exit").write_text(str(p.returncode))
            except subprocess.TimeoutExpired:
                timed_out = True
        return {"exit_code": _exit_code(out), "timed_out": timed_out, "argv": argv}

    def score(self, run_id: str, work: Path, parent: Path, out: Path, task_dir: Path) -> dict:
        env = {**os.environ, "ORACLELIB": str(BENCH)}
        with open(out / "oracle.json", "wb") as so, open(out / "oracle.stderr", "wb") as se:
            p = subprocess.run([self.python, str(task_dir / "oracle.py"), "--tree", str(work), "--python", self.python],
                               stdout=so, stderr=se, env=env, timeout=1800)
        return {"exit_code": p.returncode, "argv": ["oracle.py"]}
