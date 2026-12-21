// READ-ONLY FILE TOOLS FOR A ROUTED MODEL (2026-12-21). A drafting command
// allows `claude -p` Read, Glob and Grep; a model behind a shim now gets the
// same three, confined to the project, and nothing that writes or runs.
// A fake chat-completions server plays the model. No real model, no network.
//
//   npm run test:shim-file-tools
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { callFileTool, confined, fileToolsFor, globToRegExp } from "../scripts/shim/file_tools.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SHIM = join(ROOT, "scripts", "vg_openai_shim.mjs");

let base, proj, outside, fake, url;
const seen = [];

before(async () => {
  base = mkdtempSync(join(tmpdir(), "vg-shim-files-"));
  proj = join(base, "proj");
  outside = join(base, "outside");
  mkdirSync(join(proj, "src", "deep"), { recursive: true });
  mkdirSync(join(proj, "node_modules", "pkg"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(proj, "src", "app.py"), "import os\n\ndef main():\n    return os.getcwd()\n");
  writeFileSync(join(proj, "src", "deep", "util.ts"), "export const answer = 42;\n");
  writeFileSync(join(proj, "README.md"), "# demo\nanswer lives in util\n");
  writeFileSync(join(proj, ".env"), "SECRET=never\n");
  writeFileSync(join(proj, ".env.local"), "SECRET=never\n");
  writeFileSync(join(proj, "node_modules", "pkg", "index.js"), "const answer = 1;\n");
  writeFileSync(join(outside, "private.txt"), "not yours\n");
  symlinkSync(join(outside, "private.txt"), join(proj, "link.txt"));

  // the model: asks for one tool per turn as the prompt's first word says, then reports what it got
  fake = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const q = JSON.parse(body);
      seen.push(q);
      const tool = q.messages.find((m) => m.role === "tool");
      const want = JSON.parse(q.messages[0].content);
      const message = tool
        ? { role: "assistant", content: `got: ${tool.content}` }
        : { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: want.tool, arguments: JSON.stringify(want.args) } }] };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: tool ? "stop" : "tool_calls" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${fake.address().port}/v1`;
});
after(() => { fake?.close(); rmSync(base, { recursive: true, force: true }); });

function shim(want, allowed, denied = "Edit,Write") {
  const args = [SHIM, "--openai-endpoint", url, "--openai-model", "m", "--openai-api", "chat",
    "-p", "--output-format", "json", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
    ...(allowed ? ["--allowedTools", allowed] : []), "--disallowedTools", denied, "--", JSON.stringify(want)];
  const env = { ...process.env };
  for (const k of ["OPENAI_API_KEY", "VG_OPENAI_KEY", "OPENAI_BASE_URL", "VG_OPENAI_TOOLS"]) delete env[k];
  return new Promise((resolve) => execFile(process.execPath, args, { cwd: proj, env, timeout: 30_000 },
    (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, stdout, stderr })));
}

test("offered only when allowed, never when denied, and only the three that read", () => {
  assert.deepEqual(fileToolsFor({ "--allowedTools": "Read,Glob,Grep" }).map((t) => t.name), ["Read", "Glob", "Grep"]);
  assert.deepEqual(fileToolsFor({}), [], "no --allowedTools: none, as before");
  assert.deepEqual(fileToolsFor({ "--allowedTools": "Read,Bash,Write,Edit" }).map((t) => t.name), ["Read"], "nothing that writes or runs exists to offer");
  assert.deepEqual(fileToolsFor({ "--allowedTools": "Read,Grep", "--disallowedTools": "Grep,Edit" }).map((t) => t.name), ["Read"]);
});

test("Read, Glob and Grep answer from the project", () => {
  const r = callFileTool("Read", { file_path: "src/app.py" }, proj);
  assert.equal(r.isError, false);
  assert.match(r.text, /^\s+1\timport os\n\s+2\t\n\s+3\tdef main\(\):/);
  assert.match(callFileTool("Read", { file_path: join(proj, "src", "app.py"), offset: 3, limit: 1 }, proj).text, /^\s+3\tdef main\(\):\n\[5 lines in all/);
  assert.equal(callFileTool("Glob", { pattern: "**/*.ts" }, proj).text, "src/deep/util.ts");
  assert.equal(callFileTool("Glob", { pattern: "*.py" }, proj).text, "src/app.py", "a bare name matches at any depth");
  assert.equal(callFileTool("Glob", { pattern: "*.ts", path: "src" }, proj).text, "src/deep/util.ts");
  assert.equal(callFileTool("Grep", { pattern: "answer" }, proj).text, "README.md:2: answer lives in util\nsrc/deep/util.ts:1: export const answer = 42;", "dependencies are not walked");
  assert.equal(callFileTool("Grep", { pattern: "answer", glob: "*.ts" }, proj).text, "src/deep/util.ts:1: export const answer = 42;");
  assert.equal(callFileTool("Grep", { pattern: "nothing-here" }, proj).text, "(no line matches)");
  assert.ok(globToRegExp("src/**/*.{ts,tsx}").test("src/a/b.tsx"));
  assert.equal(globToRegExp("src/*.ts").test("src/a/b.ts"), false);
});

test("the floors: nothing outside the project, no secrets file, by any spelling", () => {
  for (const p of ["../outside/private.txt", join(outside, "private.txt"), "link.txt", "/etc/passwd"]) {
    const r = callFileTool("Read", { file_path: p }, proj);
    assert.equal(r.isError, true, p);
    assert.match(r.text, /outside the project/, p);
    assert.doesNotMatch(r.text, /not yours|root:/);
  }
  for (const p of [".env", ".env.local", join(proj, ".env")]) {
    const r = callFileTool("Read", { file_path: p }, proj);
    assert.equal(r.isError, true);
    assert.match(r.text, /secrets file/);
  }
  assert.doesNotMatch(callFileTool("Grep", { pattern: "SECRET" }, proj).text, /never/, "a search never opens one");
  assert.doesNotMatch(callFileTool("Glob", { pattern: "**/.env*" }, proj).text, /\.env/, "nor lists one");
  assert.throws(() => confined(proj, "../outside"), /outside the project/);
  assert.equal(callFileTool("Grep", { pattern: "(" }, proj).isError, true, "a bad pattern is an answer, not a crash");
});

test("through the shim: an allowed model reads a project file; one not allowed is offered nothing and refused", async () => {
  const ok = await shim({ tool: "Read", args: { file_path: "src/deep/util.ts" } }, "Read,Glob,Grep");
  assert.equal(ok.code, 0, ok.stderr);
  assert.match(JSON.parse(ok.stdout).result, /got: \s+1\texport const answer = 42;/);
  assert.deepEqual(seen.at(-2).tools.map((t) => t.function.name), ["Read", "Glob", "Grep"], "under the names the prompts use");

  const secret = await shim({ tool: "Read", args: { file_path: ".env" } }, "Read");
  assert.match(JSON.parse(secret.stdout).result, /got: ERROR: .*secrets file/);
  assert.doesNotMatch(secret.stdout, /never/);

  seen.length = 0;
  const none = await shim({ tool: "Read", args: { file_path: "src/app.py" } }, null);
  assert.equal(none.code, 0, none.stderr);
  assert.equal(seen[0].tools, undefined, "no --allowedTools: no tool is offered");
  assert.match(JSON.parse(none.stdout).result, /got: ERROR: Read is not available in this session/);
  assert.doesNotMatch(none.stdout, /import os/);
});
