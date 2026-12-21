// The variable each coding agent sets in the commands it runs, for server
// code that asks only "is an agent running this?" (autonomy.ts). The hosts'
// adapters hold the same names as their first mark (scripts/cli/hosts/*.mjs);
// test:hosts holds this list to them, so adding a host there fails until it is
// added here. Import-free: it sits in the strict type-checked closure.

export const AGENT_SESSION_VARS: readonly string[] = ["CLAUDECODE", "CODEX_THREAD_ID"];

/** Where each agent's hooks are written, with the name a person knows it by
 *  (the adapters' `hooks.file` and `label`; held to them by the same test). */
export const AGENT_HOOK_FILES: ReadonlyArray<{ label: string; file: readonly string[] }> = [
  { label: "Claude Code", file: [".claude", "settings.local.json"] },
  { label: "Codex", file: [".codex", "hooks.json"] },
];

/** Whether this environment is a coding agent's: one of its session variables is set. */
export const inAgentSession = (env: Record<string, string | undefined>): boolean => AGENT_SESSION_VARS.some((name) => !!env[name]);
