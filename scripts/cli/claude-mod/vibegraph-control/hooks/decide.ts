// THE ONLY COMMAND LINE THAT DECIDES. register.tsx runs it from a person's
// press in the pane (Agree / Reject) and from nowhere else; nothing the model
// can call reaches it. It is `inbox agree|reject <id> --via pane --expect
// <stamp>` through the decision argv `init --mod` wrote: Claude's marks
// removed and the pane's marker set (scripts/cli/actor.mjs, the pane door),
// so the record says the person decided, through the pane. The stamp makes a
// press on an item that changed since it was drawn a refusal, never a
// decision on something unseen. Pure: no `$` here.
import { INSTALL } from './install'
import type { InboxItem } from '../types'
import type { Run } from './cli'

export type Decided = { ok: boolean; stale?: boolean; detail: string }

export function decisionCommand(item: InboxItem, decision: 'agree' | 'reject'): { argv: string[]; init: { cwd?: string; env: Record<string, string>; timeoutMs: number } } | null {
  if (!INSTALL.decide.length) return null
  return {
    argv: [...INSTALL.decide, 'inbox', decision, item.id, '--via', 'pane', ...(item.stamp ? ['--expect', item.stamp] : []), '--json', '--root', INSTALL.root || '.'],
    init: { ...(INSTALL.cwd ? { cwd: INSTALL.cwd } : {}), env: { ...INSTALL.decideEnv }, timeoutMs: 600000 },
  }
}

export function parseDecision(r: Run): Decided {
  try {
    const j = JSON.parse(r.stdout) as { results?: Array<{ ok: boolean; detail: string; stale?: boolean }> }
    const one = j.results?.[0]
    if (one) return { ok: one.ok, ...(one.stale ? { stale: true } : {}), detail: one.detail }
  } catch { /* not JSON: a refusal on stderr */ }
  return { ok: false, detail: (r.stderr.trim() || r.stdout.trim() || `exit ${r.exitCode}`).split('\n').slice(-3).join(' ') }
}
