#!/usr/bin/env node
// A stand-in for `claude -p … --output-format stream-json` in the hooked-run
// e2e (VG_CLAUDE_BIN). It behaves like a session that edits app.py — and it
// RUNS THE HOOK COMMANDS it was handed through --settings, exactly as Claude
// Code would (session-start, then post-edit after its edit), so the test
// proves the injected hooks fire and block, not only that a flag was passed.
//
// The task decides the edit: a task containing "purge" calls store.purge
// from app.py (breaking the fixture's stated rule c1); anything else only
// rewrites a docstring. A task containing "ask" also asks the person a
// `QUESTION:` and, answered, says what it did with the answer. Every argument
// is recorded in .vibegraph/fake-claude-args.json for the spec to read.
//
// 2026-10-16 — the run is a conversation: with `--input-format stream-json`
// each user message arrives on stdin, every turn ends with a `result`, and
// the session ends when stdin closes (the person pressed Finish). Without
// the flag the task is the last argument and there is one turn (the old shape).
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const argv = process.argv.slice(2);
const si = argv.indexOf("--settings");
const settings = si >= 0 ? JSON.parse(argv[si + 1]) : null;
mkdirSync(".vibegraph", { recursive: true });
writeFileSync(join(".vibegraph", "fake-claude-args.json"), JSON.stringify({ argv, settings }, null, 2));

const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
const say = (text) => out({ type: "assistant", message: { content: [{ type: "text", text }] } });
const hook = (event, input) => {
  const cmd = settings?.hooks?.[event]?.[0]?.hooks?.[0]?.command;
  if (!cmd) return { code: null, stdout: "", stderr: "" };
  try {
    const stdout = execSync(cmd, { input: JSON.stringify(input), encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"], shell: "/bin/sh" });
    return { code: 0, stdout, stderr: "" };
  } catch (e) {
    return { code: e.status, stdout: String(e.stdout ?? ""), stderr: String(e.stderr ?? "") };
  }
};
const result = (text) => out({ type: "result", subtype: "success", is_error: false, num_turns: 3, duration_ms: 1234, total_cost_usd: 0.05, result: text });

out({ type: "system", subtype: "init", session_id: "fake-hooked" });
const start = hook("SessionStart", { session_id: "fake-hooked", source: "startup" });
if (start.stdout.includes("Stated rules")) say("Read the VibeGraph orientation: 1 stated rule.");

// 2026-10-26: the clean task also narrates, runs a command with its own
// description (and that command's result), and ends with the summary block
// the framing asks for, so the timeline and the chips have something to show
const SUMMARY = {
  files: [{ path: "app.py", change: "edited" }],
  gates: [{ name: "tests", command: "python -m pytest -q", result: "3 passed", ok: true }],
  unchanged: ["store.py"],
  choices: [{ text: "Kept the docstring to one sentence.", why: "the module's other docstrings are one line" }],
  notDone: [{ text: "the store's own docstrings" }],
};

function firstTurn(task) {
  hook("UserPromptSubmit", { session_id: "fake-hooked", prompt: task });
  const clean = !/purge/.test(task) && !/\bask\b/.test(task);
  if (clean) say("Reading app.py before changing the docstring.");
  out({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-edit-1", name: "Edit", input: { file_path: "app.py" } }] } });
  let src = readFileSync("app.py", "utf-8");
  if (/purge/.test(task)) {
    src = src.replace("from store import save", "from store import save, purge") + "\n\ndef wipe():\n    \"\"\"Clear everything.\"\"\"\n    return purge()\n";
  } else {
    src = src.replace('"""Create a record."""', '"""Create one record and return what was stored."""');
  }
  writeFileSync("app.py", src);
  const post = hook("PostToolUse", { session_id: "fake-hooked", tool_name: "Edit", tool_input: { file_path: join(process.cwd(), "app.py") } });
  if (post.code === 2) out({ type: "user", message: { content: [{ type: "tool_result", content: post.stderr }] } });
  else out({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-edit-1", content: "The file app.py has been updated." }] } });
  if (/\bask\b/.test(task)) { say("I clarified create()'s docstring.\nQUESTION: Should the docstring also say what happens on a duplicate id?"); result("Waiting for your answer."); return; }
  if (clean) {
    out({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-bash-1", name: "Bash", input: { command: "python -m pytest -q", description: "Run the record tests" } }] } });
    out({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-bash-1", content: "...\n3 passed in 0.01s" }] } });
  }
  result(/purge/.test(task) ? "Added wipe() to app.py." : `Clarified create()'s docstring.\n\n\`\`\`vg-run-summary\n${JSON.stringify(SUMMARY)}\n\`\`\``);
}

if (!argv.includes("--input-format")) {
  firstTurn(argv[argv.length - 1]);
} else {
  let turn = 0;
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    const text = m?.message?.content?.[0]?.text ?? "";
    if (turn++ === 0) { firstTurn(text); return; }
    hook("UserPromptSubmit", { session_id: "fake-hooked", prompt: text });
    // the answer leads to an edit of its own: the same session goes on working
    out({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: "app.py" } }] } });
    writeFileSync("app.py", readFileSync("app.py", "utf-8") + `\n# answered: ${text.replace(/\n/g, " ").slice(0, 60)}\n`);
    hook("PostToolUse", { session_id: "fake-hooked", tool_name: "Edit", tool_input: { file_path: join(process.cwd(), "app.py") } });
    say(`Understood: ${text.slice(0, 80)} — the docstring now says so.`);
    result("Done, with your answer.");
  });
  rl.on("close", () => process.exit(0));
}
