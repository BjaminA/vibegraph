// /vibegraph-control: VibeGraph beside a Claude Code chat. Claude proposes
// through the agent doors VibeGraph already has; the person decides with a
// press in the pane; the viewer follows the conversation. Installed by
// `vibegraph-knowledge init --mod`.
//
//   /vibegraph-control [on|off]   open the pane (and tell Claude how to use it)
//   mcp__vibegraph-control__show  Claude takes the pane and the viewer to a place
//   the guard                     refuses a tool call that would take a person's step
//
// Every call on `$` is in this file (the engine follows `$` into functions
// declared here only); the other modules are pure.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Inbox, InboxItem, MapView, Tab, TextView, ThreadRow, ThreadView } from '../types'
import { parseGoSpec, goSpec, goWords, type GoTarget } from './go_target'
import { personsStepIn, refusal } from './guard'
import { paneTree, type PaneActions } from './pane'
import { INBOX_ARGS, MAP_ARGS, NOT_INSTALLED, SHOW_ARGS, THREADS_ARGS, parseInbox, parseMap, parseShow, parseText, parseThreads, readCommand, type Run } from './cli'
import { decisionCommand, parseDecision } from './decide'
import { LENSES } from './state'

const PANE = 'vibegraph'

// The session's values (contract: types/index.d.ts); a shape tag on each
// structured one, so a reload after a change of shape reads the old as unset.
const active = atom({ plugin: 'vibegraph-control', key: 'active' } as const, false)
const tab = atom({ plugin: 'vibegraph-control', key: 'tab' } as const, 'inbox' as Tab)
const inbox = atom({ plugin: 'vibegraph-control', key: 'inbox' } as const, null as Inbox | null, { shape: 'inbox-1' })
const plan = atom({ plugin: 'vibegraph-control', key: 'plan' } as const, null as TextView | null, { shape: 'text-1' })
const rules = atom({ plugin: 'vibegraph-control', key: 'rules' } as const, null as TextView | null, { shape: 'text-1' })
const map = atom({ plugin: 'vibegraph-control', key: 'map' } as const, null as MapView | null, { shape: 'map-1' })
const lens = atom({ plugin: 'vibegraph-control', key: 'lens' } as const, 'overview')
const thread = atom({ plugin: 'vibegraph-control', key: 'thread' } as const, null as ThreadView | null, { shape: 'thread-1' })
const threads = atom({ plugin: 'vibegraph-control', key: 'threads' } as const, [] as ThreadRow[], { shape: 'threads-1' })
const busy = atom({ plugin: 'vibegraph-control', key: 'busy' } as const, null as string | null)
const notice = atom({ plugin: 'vibegraph-control', key: 'notice' } as const, null as string | null)
const expanded = atom({ plugin: 'vibegraph-control', key: 'expanded' } as const, [] as string[], { shape: 'expanded-1' })
const viewer = atom({ plugin: 'vibegraph-control', key: 'viewer' } as const, null as string | null)
const follow = atom({ plugin: 'vibegraph-control', key: 'follow' } as const, true)
const filter = atom({ plugin: 'vibegraph-control', key: 'filter' } as const, '')

const SHOW = 'mcp__vibegraph-control__show'

const SECTION = `VibeGraph control is on in this session. A VibeGraph pane sits beside the chat: its Inbox lists every decision waiting for the person (plan proposals, rules, groups, scopes, skills, specs), and only the person can press Agree or Reject there. You propose: plan edit --as agent or vibegraph_plan_edit, constraints add --as agent or constraint propose, vibegraph_propose_architecture. You never agree, ratify or reject; a tool call that tries is refused. When you discuss or plan a feature, call ${SHOW} with the place it concerns (thread:<entry point id>, plan, inbox, rules, map:<lens>, box:<id>) so the person sees it in the pane and in the viewer, and say what now waits in the Inbox.`

const SHOW_DESC = 'Show the person a place in VibeGraph: the pane beside the chat switches to it and the viewer goes there too. target: thread:<entry point id> | inbox | plan | rules | map | map:<lens> (birdseye, overview, tools, flows, payloads, trust) | map:<lens>:<box id> | box:<box id> | rule:<id> | brief | file:<path> | stack | agents | direction | models | board. Moves views only; decides nothing.'
const SHOW_SCHEMA = { type: 'object', properties: { target: { type: 'string', description: 'where, e.g. thread:app.py:main, plan, map:flows' } }, required: ['target'] }

let browserOpened = false
let refreshTimer: { cancel: () => void } | null = null

async function run($: EngineInterface, args: string[], timeoutMs = 120000): Promise<Run> {
  const c = readCommand(args, timeoutMs)
  if (!c) return { exitCode: 3, stdout: '', stderr: NOT_INSTALLED }
  try { return await $.process.run(c.argv, c.init) } catch (err) { return { exitCode: 1, stdout: '', stderr: String(err) } }
}

async function loadTab($: EngineInterface, t: Tab, sensors = false): Promise<void> {
  if (t === 'inbox') { const v = parseInbox(await run($, INBOX_ARGS(sensors), sensors ? 600000 : 120000)); await update($, inbox, () => v); return }
  if (t === 'plan') { const v = parseText(await run($, ['plan', 'show'])); await update($, plan, () => v); return }
  if (t === 'rules') { const v = parseText(await run($, ['constraints', 'list'])); await update($, rules, () => v); return }
  if (t === 'map') { const l = await read($, lens); const v = parseMap(await run($, MAP_ARGS(l), 300000), l); await update($, map, () => v); return }
  if (!(await read($, threads)).length) { const v = parseThreads(await run($, THREADS_ARGS, 300000)); await update($, threads, () => v) }
  const cur = await read($, thread)
  if (cur) await openThread($, cur.id)
}

async function openThread($: EngineInterface, id: string): Promise<void> {
  const v = parseText(await run($, ['brief', id, '--contract'], 300000))
  await update($, thread, () => ({ id, text: v.error ? `Could not read the contract: ${v.error}` : v.text }))
}

async function openTab($: EngineInterface, t: Tab): Promise<void> {
  await update($, tab, () => t)
  await loadTab($, t)
}

async function refreshAll($: EngineInterface): Promise<void> {
  await loadTab($, 'inbox')
  const t = await read($, tab)
  if (t !== 'inbox') await loadTab($, t)
}

async function toViewer($: EngineInterface, spec: string, open: boolean): Promise<ReturnType<typeof parseShow>> {
  const v = parseShow(await run($, SHOW_ARGS(spec, open), 180000))
  if (v.url) await update($, viewer, () => v.url!)
  return v
}

/** A person's press (pane.tsx calls it through the actions below): the one place a decision runs. */
async function pressed($: EngineInterface, item: InboxItem, decision: 'agree' | 'reject'): Promise<void> {
  const c = decisionCommand(item, decision)
  await update($, busy, () => item.id)
  let r: Run
  try { r = c ? await $.process.run(c.argv, c.init) : { exitCode: 3, stdout: '', stderr: NOT_INSTALLED } } catch (err) { r = { exitCode: 1, stdout: '', stderr: String(err) } }
  const d = parseDecision(r)
  await update($, notice, () => (d.ok ? `${decision === 'agree' ? 'agreed' : 'rejected'}: ${d.detail}` : d.stale ? `${item.id} changed since it was shown: look at it again` : `not decided: ${d.detail}`))
  await update($, busy, () => null)
  await refreshAll($)
}

/** The pane's tab for a place, or null when only the viewer shows it. */
function tabFor(t: GoTarget): Tab | null {
  if (t.go === 'thread') return 'thread'
  if (t.go === 'map') return 'map'
  if (t.go === 'rule') return 'rules'
  if (t.go === 'sheet') return t.id === 'inbox' ? 'inbox' : t.id === 'plan' ? 'plan' : t.id === 'rules' ? 'rules' : null
  return null
}

async function showPlace($: EngineInterface, spec: string): Promise<string> {
  const p = parseGoSpec(spec)
  if ('error' in p) return `refused: ${p.error}`
  const t = p.target
  const where = tabFor(t)
  const said: string[] = []
  if (where) {
    if (t.go === 'map' && t.lens && (LENSES as readonly string[]).includes(t.lens)) await update($, lens, () => t.lens!)
    await update($, tab, () => where)
    if (t.go === 'thread') await openThread($, t.id)
    await loadTab($, where)
    await $.ui.open({ id: PANE, title: 'VibeGraph' })
    said.push(`the pane shows ${goWords(t)}`)
  }
  if (await read($, follow)) {
    const v = await toViewer($, goSpec(t), !browserOpened && !where)
    if (v.opened) browserOpened = true
    said.push(v.ok ? (v.delivered ? `the viewer shows it (${v.url})` : v.opened ? 'the viewer opened on it' : `the viewer is ready at ${v.url}`) : `the viewer: ${v.error}`)
  }
  return said.length ? `${said.join('; ')}.` : `${goWords(t)} is shown only in the viewer, and following it is off.`
}

const TOUCHES = /\b(plan|constraints?|architecture|scope|claim|brief|software|direction|skills|inbox)\b/
const PROPOSING = /^mcp__vibegraph__vibegraph_(plan_edit|state_constraint|propose_architecture|scope_node|generate_thread_skill|sweep_thread_skills)$/
function touchesVibegraph(tool: string, input: Record<string, unknown>): boolean {
  if (PROPOSING.test(tool)) return true
  if (tool !== 'Bash' && tool !== 'PowerShell') return false
  const c = String(input.command ?? '')
  return /vibegraph-knowledge|@(?:benallott|bjamina)\/vibegraph|(^|[\s;&|])vibegraph\s|\bvgk\b|scripts\/cli\/main\.mjs/.test(c) && TOUCHES.test(c)
}

function specFor(t: Tab, l: string, threadId: string | undefined): string {
  if (t === 'map') return `map:${l}`
  if (t === 'thread') return threadId ? `thread:${threadId}` : 'map'
  return t
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'vibegraph-control', description: 'VibeGraph beside the chat: decide what waits (only you can press), see the plan, the map and threads; the viewer follows the conversation' })
    await $.tool.register({ name: 'show', description: SHOW_DESC, inputSchema: SHOW_SCHEMA })
    return next(e)
  })

  on('command.run', { command: 'vibegraph-control' }, async ($, e) => {
    if (e.args.trim() === 'off') {
      await update($, active, () => false)
      return { text: 'VibeGraph control is off for this session: Claude is no longer told about the pane (decisions stay yours; the guard stays on).' }
    }
    await update($, active, () => true)
    await $.tool.register({ name: 'show', description: SHOW_DESC, inputSchema: SHOW_SCHEMA, isDeferred: false })
    await openTab($, await read($, tab))
    if ((await read($, tab)) !== 'inbox') await loadTab($, 'inbox')
    await $.ui.open({ id: PANE, title: 'VibeGraph', focus: true })
    const ib = await read($, inbox)
    const n = ib?.items.filter((i) => i.decidable).length ?? 0
    return { text: ib?.error ? `VibeGraph pane open, but the inbox could not be read: ${ib.error}` : `VibeGraph pane open: ${n} decision${n === 1 ? '' : 's'} wait${n === 1 ? 's' : ''}. Claude proposes; you decide in the pane.`, context: [SECTION] }
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    if (!(await read($, active))) return r
    return { sections: [...r.sections, { id: 'vibegraph-control:session', text: SECTION, scope: 'session' as const }] }
  })

  on('ui.render', { component: 'Pane', requestId: 'vibegraph' }, async ($, e) => {
    const d = {
      tab: await read($, tab), inbox: await read($, inbox), note: await read($, notice), url: await read($, viewer), lens: await read($, lens),
      thread: await read($, thread), threads: await read($, threads), filter: await read($, filter), expanded: await read($, expanded), busy: await read($, busy),
      plan: await read($, plan), map: await read($, map), rules: await read($, rules),
    }
    const act: PaneActions = {
      openTab: (t) => void openTab($, t),
      press: (item, decision) => void pressed($, item, decision),
      toggleMore: (id) => void update($, expanded, (x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])),
      refreshInbox: () => void loadTab($, 'inbox'),
      runSensors: () => void (async () => { await update($, notice, () => 'running the sensors (they read the code)…'); await loadTab($, 'inbox', true); await update($, notice, () => null) })(),
      planCheck: () => void (async () => { const v = parseText(await run($, ['plan', 'check'], 300000)); await update($, plan, () => v) })(),
      planShow: () => void loadTab($, 'plan'),
      pickLens: (l) => void (async () => { await update($, lens, () => l); await loadTab($, 'map') })(),
      pickThread: (id) => void openThread($, id),
      setFilter: (v) => void update($, filter, () => v),
      rulesCheck: () => void (async () => { const v = parseText(await run($, ['check'], 300000)); await update($, rules, () => v) })(),
      rulesList: () => void loadTab($, 'rules'),
      openViewer: () => void (async () => { const v = await toViewer($, specFor(d.tab, d.lens, d.thread?.id), true); await update($, notice, () => (v.ok ? (v.delivered ? `the viewer shows it (${v.url})` : v.opened ? 'opened the viewer on it' : `the viewer is at ${v.url}`) : `the viewer: ${v.error}`)) })(),
    }
    return paneTree($.ui.resolve(e) as Record<string, unknown>, d, act)
  })

  on('tool.call', { tool: SHOW }, async ($, e) => ({ result: await showPlace($, String((e as unknown as { target?: unknown }).target ?? '')) }))

  // The guard, then the call, then the pane catching up. The guard is pure and
  // synchronous and runs before the call: a failure there refuses rather than
  // lets a decision through. After the call nothing can throw.
  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    const what = personsStepIn(String(e.tool), input)
    if (what) return { deny: refusal(what) }
    const ran = await next(e)
    try {
      if (touchesVibegraph(String(e.tool), input) && (await read($, active))) {
        refreshTimer?.cancel()
        refreshTimer = $.clock.after(1500, () => { refreshTimer = null; void refreshAll($).then(() => update($, notice, () => 'updated after Claude’s change')).catch(() => { /* the pane catches up on its next refresh */ }) })
      }
    } catch { /* the pane catches up on its next refresh */ }
    return ran
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'VibeGraph: the guard on person-only steps could not check this call, so it is refused' }))
}
