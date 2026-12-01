// When the hooks last fired, and from what kind of session (2026-10-30, a
// field review: setup called the hooks "done" on fires that were not from the
// project's own editor sessions). Claude Code names its surface in
// CLAUDE_CODE_ENTRYPOINT: `sdk-…` is print mode (`claude -p`) or an SDK, a
// script's session; anything else (`cli`, `claude-vscode`, `claude-desktop`)
// is a person's. VibeGraph's own one-shot spawns record no fire at all
// (own_call.ts). Import-free: the CLI's hook entry and setup_state both read it.

export interface HookFire {
  at: string;
  session?: string | null;
  /** CLAUDE_CODE_ENTRYPOINT of the session that fired, when it said */
  entry?: string;
  /** the last fire from a session that is not headless */
  editorAt?: string;
}

export const headlessEntry = (entry: string | null | undefined): boolean => !!entry && /^sdk/i.test(entry);

/** The record after one more fire. */
export function nextFire(prev: HookFire | undefined, at: string, session: string | null | undefined, entry: string | null | undefined): HookFire {
  const editorAt = headlessEntry(entry) ? prev?.editorAt ?? (prev && prev.entry === undefined ? prev.at : undefined) : at;
  return { at, session: session ?? null, ...(entry ? { entry } : {}), ...(editorAt ? { editorAt } : {}) };
}

/** The last fire since `since`, of any session and of a person's. A record
 *  written before entries were kept says nothing about its session, so it
 *  counts as a person's, as it always did. */
export function lastFires(fired: Record<string, HookFire>, since: number): { any: string | null; editor: string | null } {
  const at = (v: string | undefined | null) => (v && Date.parse(v) >= since ? v : null);
  const rows = Object.values(fired ?? {});
  const any = rows.map((r) => at(r.at)).filter((v): v is string => !!v).sort().at(-1) ?? null;
  const editor = rows.map((r) => at(r.editorAt ?? (r.entry === undefined ? r.at : null))).filter((v): v is string => !!v).sort().at(-1) ?? null;
  return { any, editor };
}
