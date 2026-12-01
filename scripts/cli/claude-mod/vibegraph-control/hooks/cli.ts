// Reading through the VibeGraph CLI, by the argv `init --mod` wrote for this
// machine (install.ts): which arguments each read takes, and what its answer
// means. Pure: register.tsx runs the commands. Every read here only reads or
// moves the viewer; a decision's command line is decide.ts's alone.
import { INSTALL } from './install'
import type { Inbox, MapView, TextView, ThreadRow } from '../types'

export type Run = { exitCode: number; stdout: string; stderr: string }

export const NOT_INSTALLED = 'the VibeGraph pane is not installed for this project: run `vibegraph-knowledge init --mod` in it (add --windows when Claude Code runs on Windows and the project in WSL)'

/** The full argv and options for a read, or null when nothing is installed. */
export function readCommand(args: string[], timeoutMs = 120000): { argv: string[]; init: { cwd?: string; env: Record<string, string>; timeoutMs: number } } | null {
  if (!INSTALL.read.length) return null
  return { argv: [...INSTALL.read, ...args], init: { ...(INSTALL.cwd ? { cwd: INSTALL.cwd } : {}), env: { ...INSTALL.env }, timeoutMs } }
}

const said = (r: Run) => (r.stderr.trim() || r.stdout.trim() || `exit ${r.exitCode}`).split('\n').slice(-4).join(' ')
const json = <T,>(r: Run): T | null => { try { return JSON.parse(r.stdout) as T } catch { return null } }

export const INBOX_ARGS = (sensors: boolean) => ['inbox', '--json', ...(sensors ? ['--sensors'] : []), '--root', INSTALL.root || '.']
export function parseInbox(r: Run): Inbox {
  const j = json<{ person?: string; items?: Inbox['items'] }>(r)
  return j?.items ? { person: j.person ?? 'you', items: j.items } : { person: 'you', items: [], error: said(r) }
}

export function parseText(r: Run): TextView {
  return r.exitCode === 0 || r.stdout.trim() ? { text: r.stdout.trim() || '(nothing)' } : { text: '', error: said(r) }
}

export const MAP_ARGS = (lens: string) => ['architecture', '--svg', lens, '--json']
export function parseMap(r: Run, lens: string): MapView {
  const j = json<MapView>(r)
  return j && typeof j.alt === 'string' ? j : { lens, svg: null, alt: '', summaryMd: '', error: said(r) }
}

export const THREADS_ARGS = ['show', '--list', 'threads', '--json']
export const parseThreads = (r: Run): ThreadRow[] => json<{ threads?: ThreadRow[] }>(r)?.threads ?? []

export const SHOW_ARGS = (spec: string, open: boolean) => ['show', spec, '--ensure', '--json', ...(open ? ['--open'] : [])]
export function parseShow(r: Run): { ok: boolean; url?: string; delivered?: number; opened?: boolean; error?: string } {
  const j = json<{ url?: string; delivered?: number; opened?: boolean; error?: string }>(r)
  if (!j) return { ok: false, error: said(r) }
  return j.error ? { ok: false, error: j.error, url: j.url } : { ok: true, url: j.url, delivered: j.delivered, opened: j.opened }
}
