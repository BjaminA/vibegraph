// VibeGraph's own one-shot model sessions (2026-10-30, a field review: a rule
// draft, a classification or a Brief started a headless Claude Code in the
// project, which fired the project's hooks and counted as "fired" in `doctor`
// and `setup`). Each such spawn carries this variable; the hook entry
// (main.mjs `hook`) returns at once when it sees it. A session the person
// asked for (the Agent Manager's hooked run, the chat) does not carry it.

export const OWN_CALL_ENV = "VG_OWN_CALL";

/** The environment for one of VibeGraph's own one-shot sessions. */
export function ownCallEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, [OWN_CALL_ENV]: "1" };
}
