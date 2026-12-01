// AN ACTION INPUT NO TABLE NAMES (2026-10-30, the last of a field review's
// §3.5): for an action outside SHELL_INPUTS, an input named like a script
// whose value reads as shell is read as shell, marked `guessed`, and never
// edited. A prose value under a script-like name, and an input not named like
// a script, are not read. Pinned against test/fixtures/deploy/inputs_demo.
//
//   npm run test:action-inputs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { workflowScripts, readsAsShell } from "../scripts/frontends/ci_scripts.mjs";
import { embeddedEditProblem } from "../scripts/frontends/embedded_shell.mjs";
import { parseFile } from "../scripts/frontends/bash/builder.mjs";

const ROOT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "test/fixtures/deploy/inputs_demo");
const FILE = path.join(ROOT, ".github/workflows/deploy.yml");
const text = fs.readFileSync(FILE, "utf8");

test("an unlisted action's script input is read, guessed; a table action's input as before", () => {
  const ws = workflowScripts(text);
  assert.deepEqual(ws.scripts.map((s) => [s.input, s.action, s.guessed ?? false]), [
    ["script", "example-org/remote-exec", true],
    ["command", "nick-fields/retry", false],
  ]);
  assert.equal(ws.scripts.some((s) => s.action === "example-org/announce"), false, "a sentence under `command:` is not shell; `message:` is not named like a script");
  assert.equal(ws.scripts.some((s) => s.action === "example-org/cli-action"), false, "one line of arguments, no shell syntax: the action's own CLI");
});

test("reads as shell: commands and comments yes; a sentence, a mapping, a list, JSON no", () => {
  assert.equal(readsAsShell("# deploy\ncd /srv/app\n./run.sh --fast"), true);
  assert.equal(readsAsShell("Deploy the app to production now."), false);
  assert.equal(readsAsShell("name: app\nreplicas: 2"), false);
  assert.equal(readsAsShell("- first\n- second"), false);
  assert.equal(readsAsShell('{"a": 1}'), false);
});

test("the guessed script is parsed with the file and hops to the project's script", async () => {
  const { ir, dropped } = await parseFile(FILE, "deploy");
  assert.equal(dropped, 0, "the guessed script parses as shell");
  assert.ok(ir.nodes.some((n) => n.type === "call" && /migrate\.sh$/.test(n.funcName ?? "")), "the call to ./scripts/migrate.sh");
  assert.deepEqual(ir.embedded.scripts.filter((s) => s.guessed).map((s) => s.input), ["script"]);
});

test("an edit inside a guessed input is refused; one in a table action's input is not", () => {
  const guessed = text.replace("systemctl restart app", "systemctl restart app-web");
  const line = text.split("\n").findIndex((l) => l.includes("systemctl restart app")) + 1;
  assert.match(embeddedEditProblem("github-workflow", text, guessed, line) ?? "", /only guessed to be shell/);
  const listed = text.replace("curl -fsS https://deploy.example.test/health", "curl -fsS https://deploy.example.test/ready");
  const line2 = text.split("\n").findIndex((l) => l.includes("curl -fsS")) + 1;
  assert.equal(embeddedEditProblem("github-workflow", text, listed, line2), null);
});
