// WHAT A COMMAND SAYS ABOUT THE NETWORK (2026-12-11): a tool run as a command
// names no URL, so its line read "encryption not known" even for `git status`.
// Each case is a small project written to a temp folder and mapped whole. The
// rule under test: a line is cleared only when every command of the program in
// the files its box reaches is proven to stay on the machine.

import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { strayCommands } from "../src/server/edge_commands.ts";

const SH = "#!/usr/bin/env bash\nset -euo pipefail\n";
const MAIN = '\n\nif __name__ == "__main__":\n    main()\n';

function map(files) {
  const root = mkdtempSync(join(tmpdir(), "vg-edge-cmd-"));
  try {
    for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); }
    const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
    const m = archModelForEnvelope(env, buildStackIndex(env, root), buildCrossingIndex(env), root, undefined, { applyStore: false });
    const listing = m.edges.map((e) => `${e.from} -> ${e.to}: ${e.channels?.protection?.value} ${e.channels?.protection?.evidence ?? e.channels?.interaction?.evidence}`).join("\n");
    return { m, listing, to: (tool) => { const e = m.edges.find((x) => x.to === `tool:${tool}`); assert.ok(e, `no line to ${tool}\n${listing}`); return e; } };
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("a line whose every command is local crosses no network: no protection mark, and it says which command", () => {
  const { to } = map({ "run.sh": `${SH}git status --short\ngit -C "$PWD" rev-parse HEAD\n` });
  const c = to("git").channels;
  assert.equal(c.protection, undefined);
  assert.match(c.interaction.evidence, /every call is a local command \(git (status|rev-parse) at run\.sh:\d\): no network crossed/);
});

test("one command that can reach a remote keeps the line unknown, and is named", () => {
  const { to } = map({ "run.sh": `${SH}git status --short\ngit fetch origin main\n` });
  const p = to("git").channels.protection;
  assert.equal(p.value, "unknown");
  assert.match(p.evidence, /git fetch at run\.sh:4/);
  assert.match(p.evidence, /1 more call is a local command/);
});

const HELPER = `"""Runs git."""
import subprocess


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True).stdout


`;

test("a helper is as local as what its callers ask of it, a chained call among them", () => {
  const { to } = map({ "tool.py": `${HELPER}def main():\n    print(git(".", "log", "--oneline"))\n    print(git(".", "rev-parse", "HEAD").strip())${MAIN}` });
  const c = to("git").channels;
  assert.equal(c.protection, undefined, c.protection?.evidence);
  assert.match(c.interaction.evidence, /what git is asked by its callers/);
});

test("a chained caller that fetches keeps the helper's line unknown", () => {
  const { to } = map({ "tool.py": `${HELPER}def main():\n    print(git(".", "log", "--oneline"))\n    print(git(".", "-c", "a.b=c", "fetch", "origin").strip())${MAIN}` });
  const p = to("git").channels.protection;
  assert.equal(p?.value, "unknown");
  assert.match(p.evidence, /git fetch, through git at tool\.py:\d+/);
});

test("a fetch through a runner the parser files under another name still counts", () => {
  const { to } = map({
    "tool.py": `import subprocess\n\nfrom runner import run_all\n\n\ndef main():\n    subprocess.run(["git", "status"])\n    run_all(["git", "fetch", "origin"])${MAIN}`,
    "runner.py": "import subprocess\n\n\ndef run_all(cmd):\n    return subprocess.run(cmd, check=True)\n",
  });
  const p = to("git").channels.protection;
  assert.equal(p?.value, "unknown");
  assert.match(p.evidence, /git fetch at tool\.py:8/);
});

test("--version is local for any program; gh has one transport", () => {
  const { to } = map({ "run.sh": `${SH}claude --version\ngh pr list\n` });
  assert.equal(to("claude").channels.protection, undefined);
  const gh = to("gh").channels.protection;
  assert.equal(gh.value, "tls");
  assert.match(gh.evidence, /^gh speaks to its GitHub host over https only \(run\.sh:4\)$/);
});

test("a git setting that names a URL is not where the command goes", () => {
  const { m, listing } = map({ "run.sh": `${SH}git config "http.https://github.com/.extraheader" "X: y"\ngit push origin main\n` });
  assert.ok(!m.edges.some((e) => /http\.https/.test(e.to)), listing);
});

test("a URL is followed through shell names, a default is said to be one, and a loopback default proves nothing", () => {
  const { to, m, listing } = map({
    "a.sh": `${SH}API="\${APP_API:-https://api.example.com}"\ncurl -fsS "$API/v1/ping"\n`,
    "b.sh": `${SH}BASE="\${APP_DEV:-http://127.0.0.1:9}"\ncurl -fsS "$BASE/v1/ping"\n`,
  });
  const p = to("curl@api.example.com").channels.protection;
  assert.equal(p.value, "tls");
  assert.match(p.evidence, /the default, which \$APP_API can replace/);
  assert.equal(to("curl").channels.protection?.value, "unknown", listing);
  assert.ok(!m.edges.some((e) => /127/.test(e.to)));
});

test("a class constant is read under self, unless something sets it on the instance", () => {
  const cls = (init) => `import urllib.request\n\n\nclass Client:\n    BASE = "https://api.example.com"\n${init}\n    def ping(self):\n        resp = urllib.request.urlopen(f"{self.BASE}/v1/ping")\n        return resp.read()\n\n\ndef main():\n    c = Client()\n    c.ping()${MAIN}`;
  const is = map({ "c.py": cls("") });
  assert.equal(is.to("urllib").channels.protection.value, "tls");
  const set = map({ "c.py": cls('\n    def __init__(self, base):\n        self.BASE = base\n') });
  assert.equal(set.to("urllib").channels.protection.value, "unknown", set.listing);
});

// `module/curl.call` is the id in both files: the id alone named the first one
test("two files with the same node id: each call is read in the file it is written in", () => {
  const { to, listing } = map({
    "a.sh": `${SH}curl http://127.0.0.1:8080/health\n`,
    "b.sh": `${SH}curl https://api.example.com/v1/up\n`,
  });
  const e = to("curl@api.example.com");
  assert.deepEqual([...new Set(e.refs.map((r) => r.file))], ["b.sh"], listing);
  assert.deepEqual([...new Set(to("curl").refs.map((r) => r.file))], ["a.sh"]);
});

// ── the scan itself: what counts, and what only names the program ──
const strays = (file, text, tool = "git") => strayCommands([file], () => text.split("\n"), tool)?.map((x) => x.says);

test("the scan counts what it cannot read, and passes over messages, package lists and comments", () => {
  assert.deepEqual(strays("a.sh", '# git fetch\necho "git fetch failed"\napt-get install git curl\ncommand -v git >/dev/null\ngit log'), []);
  assert.deepEqual(strays("a.sh", "echo start; git push\nsudo -u app git pull\ngit $ARGS"), ["git push", "git pull", "git with words the code computes"]);
  assert.deepEqual(strays("a.sh", 'for r in a b; do git fetch "$r"; done'), ["git fetch"]);
  assert.deepEqual(strays("a.py", 'raise E(f"git {x} failed")\nrun(["git", "status"])'), []);
  assert.deepEqual(strays("a.py", 'run("git fetch origin", shell=True)\nGIT = "git"\nrun(["git"] + args)\nrun(["git", *args])'),
    ["git fetch", "git, named in a variable", "git with words the code computes", "git with words the code computes"]);
  assert.deepEqual(strays("a.mjs", 'execFile("git", ["clone", url]);\nexecFile("git", ["diff"]);'), ["git clone"]);
  assert.equal(strayCommands(["a.py"], () => null, "git"), null, "a file that cannot be read proves nothing");
});
