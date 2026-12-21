// HOST: OpenAI Codex CLI (2026-12-19). Read from Codex's own documentation and
// source (openai/codex, release rust-v0.179.0), not from memory:
//
//   hooks        the same event names, stdin fields and reply fields as Claude
//                Code (`hookSpecificOutput.additionalContext`, exit 2 with the
//                reason on stderr); a project's hooks live in .codex/hooks.json
//                and run only once the project and the hook are TRUSTED (/hooks).
//                Hooks are on by default (features: `hooks`, stable). Reply
//                schemas refuse unknown fields; VibeGraph sends only
//                hookSpecificOutput{hookEventName, additionalContext} and
//                systemMessage. SessionStart `source` includes compact and
//                clear, which is what resets the delivery record.
//   edits        one tool, `apply_patch`, whose input is `{command: <patch>}`:
//                the files are named inside the patch text, not in a field.
//   shell        `tool_name` is "Bash" (hook_names.rs).
//   context      a hook's text is kept inline up to 2,500 tokens, counted as
//                bytes / 4 (output_spill.rs, truncate.rs): 10,000 bytes.
//   marks        CODEX_THREAD_ID, CODEX_SESSION_ID and CODEX_CI=1 are put into
//                every command the agent runs (exec_env.rs, unified exec).
//   instructions AGENTS.md; skills in .agents/skills, called as $name.
//
// Not confirmed, so not relied on: whether a hook's own process carries the
// marks (the installed command says `--host codex` itself).
//
// 2026-12-21, run live (codex 0.179.0 against a scripted model): the four
// hooks fire, their text reaches the model, a shell edit arrives as tool
// `Bash` and a patch as `apply_patch` with `tool_input.command` the patch
// text, and a block's stderr is what the model is told.

import { closeSync, openSync, readSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";

const PATCH_TOOLS = /^(apply_patch|Edit|Write)$/;
const FILE_LINE = /^\*\*\* (Add|Update|Delete) File: (.+)$/gm;
const MOVE_LINE = /^\*\*\* Move to: /m;

/** Every string inside a tool input, whatever it is nested in. */
function strings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, out);
  return out;
}

/** The files a patch names: [{op: "Add"|"Update"|"Delete", path}], and whether it moves one. */
export function patchFiles(toolInput) {
  const files = [];
  let moves = false;
  for (const text of strings(toolInput)) {
    for (const m of text.matchAll(FILE_LINE)) files.push({ op: m[1], path: m[2].trim() });
    if (MOVE_LINE.test(text)) moves = true;
  }
  return { files, moves };
}

/** A Codex payload as the hook logic reads it. One added or updated file is an
 *  edit of that file; a patch over several files, a delete or a move is read
 *  as a shell edit is: every changed source file, found by the source stamp. */
function normalize(input) {
  if (!input || typeof input.tool_name !== "string" || !PATCH_TOOLS.test(input.tool_name)) return input;
  if (typeof input.tool_input?.file_path === "string") return { ...input, tool_name: "Edit" };
  const { files, moves } = patchFiles(input.tool_input);
  const paths = [...new Set(files.map((f) => f.path))];
  if (paths.length !== 1 || moves || files.some((f) => f.op === "Delete")) return { ...input, tool_name: "Bash" };
  // a patch path is relative to the session's folder, which need not be the project root
  const file = isAbsolute(paths[0]) || !input.cwd ? paths[0] : resolve(input.cwd, paths[0]);
  return { ...input, tool_name: "Edit", tool_input: { ...input.tool_input, file_path: file } };
}

/** `source` on the first line of a Codex session file, from its first 8 KB. */
export function sessionSource(path) {
  if (typeof path !== "string" || !path) return null;
  let head;
  try {
    const fd = openSync(path, "r");
    try { const buf = Buffer.alloc(8192); head = buf.subarray(0, readSync(fd, buf, 0, 8192, 0)).toString("utf-8"); } finally { closeSync(fd); }
  } catch { return null; }
  // the instructions text that follows could hold anything: read only what stands before it
  const meta = head.split('"base_instructions"')[0];
  if (!meta.startsWith("{") || !meta.includes('"type":"session_meta"')) return null;
  return /"source":"([a-z_]+)"/.exec(meta)?.[1] ?? null;
}

export const codex = {
  id: "codex",
  label: "Codex",
  marks: [["CODEX_THREAD_ID", (v) => !!v], ["CODEX_SESSION_ID", (v) => !!v], ["CODEX_CI", (v) => v === "1"]],
  evidence: [".codex"],
  // Cursor, Copilot and others read AGENTS.md too: it adds Codex, it does not replace Claude Code
  sharedEvidence: ["AGENTS.md"],
  instructionsFile: "AGENTS.md",
  skillsDir: [".agents", "skills"],
  skillCall: (name) => `$${name}`,
  hooks: {
    file: [".codex", "hooks.json"],
    // On Unix Codex runs a hook as `$SHELL -lc "<command>"`; on Windows as
    // `cmd.exe /C "<command>"` (command_runner.rs build_command). cmd.exe runs
    // neither `VAR=value node …` nor single quotes, so on Windows the line is
    // written for it (init.mjs cmdHookCommand, and the wsl.exe form in double quotes).
    windowsForm: true,
    windowsShell: "cmd",
    specs: [
      { hostEvent: "SessionStart", event: "session-start", timeout: 60 },
      { hostEvent: "UserPromptSubmit", event: "prompt", timeout: 60 },
      // `apply_patch` also answers to Edit and Write; all three are named so the line reads as what it covers
      { hostEvent: "PostToolUse", event: "post-edit", timeout: 120, matcher: "Bash|apply_patch|Edit|Write" },
      { hostEvent: "Stop", event: "stop", timeout: 180 },
    ],
    applies: "Codex runs a project's hooks only in a trusted project, and a new or changed hook only after you trust it: open Codex here and run /hooks. This file names this machine's paths, so do not commit it",
  },
  /** 10,000 bytes inline; 9,000 characters leaves room for text that is not ASCII. */
  inlineCap: 9000,
  normalize,
  /** A Stop hook's output, when there is any, must be JSON (plain text is
   *  refused; nothing at all is accepted). Silence is said as `{}` so that no
   *  later line written to stdout can turn it into refused text. */
  reply: (event, out) => (event === "stop" && !out ? { json: {} } : out),
  /** A `codex exec` run is no person's session: its session file says
   *  `"source":"exec"` on the first line (seen live, 0.179.0). Read from the
   *  path the hook is handed; anything else, or no file, is a person's. */
  entry: (_env, input) => (sessionSource(input?.transcript_path) === "exec" ? "sdk-codex-exec" : "codex"),
};
