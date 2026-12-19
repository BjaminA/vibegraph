// HOST: Claude Code. The first host, and the shape every other one is
// translated to: the hook logic (hooks.mjs) reads Claude Code's payload fields
// and answers in Claude Code's reply fields, so this adapter changes nothing.
// What a host is: registry.mjs.

export const claude = {
  id: "claude",
  label: "Claude Code",
  /** Set in every command the host runs: [variable, does this value count]. */
  marks: [["CLAUDECODE", (v) => v === "1"], ["CLAUDE_CODE_ENTRYPOINT", (v) => !!v]],
  /** A project file or folder that says this host is used here. */
  evidence: [".claude", "CLAUDE.md"],
  /** The file the host reads at the start of every session. */
  instructionsFile: "CLAUDE.md",
  /** <base>/.claude/skills; base is the project, or the home folder with --user. */
  skillsDir: [".claude", "skills"],
  /** How a skill is called in this host's chat. */
  skillCall: (name) => `/${name}`,
  hooks: {
    /** Per user and never committed: the command names this machine's paths. */
    file: [".claude", "settings.local.json"],
    /** The wsl.exe form (a Windows-side session on a WSL project) is written for this host. */
    windowsForm: true,
    specs: [
      // Every source: startup orients; compact / clear reset what "already
      // delivered" means, since that context is gone (2026-09-29).
      { hostEvent: "SessionStart", event: "session-start", timeout: 60 },
      { hostEvent: "UserPromptSubmit", event: "prompt", timeout: 60 },
      { hostEvent: "PostToolUse", event: "post-edit", timeout: 120, matcher: "Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell" },
      { hostEvent: "Stop", event: "stop", timeout: 180 },
    ],
    /** Said after an install: when the hooks start to apply. */
    applies: "They apply from the next Claude Code session, or sooner when Claude Code reloads its settings (review them with /hooks)",
  },
  /** Claude Code keeps hook context inline up to 10,000 characters. */
  inlineCap: 9500,
  /** The host's payload as the hook logic reads it. */
  normalize: (input) => input,
  /** The hook logic's answer as the host reads it. */
  reply: (_event, out) => out,
  /** The kind of session that fired a hook (hook_fires.ts: `sdk-…` is headless). */
  entry: (env) => env.CLAUDE_CODE_ENTRYPOINT,
};
