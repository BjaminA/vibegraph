// The pane's fixed vocabulary. The session's values themselves are atoms in
// register.tsx (the engine reads `$.state` references in the file that uses them).
import type { Tab } from '../types'

export const TABS: readonly Tab[] = ['inbox', 'plan', 'map', 'thread', 'rules']
export const TAB_LABEL: Record<Tab, string> = { inbox: 'Inbox', plan: 'Plan', map: 'Map', thread: 'Thread', rules: 'Rules' }
export const LENSES = ['birdseye', 'overview', 'tools', 'flows', 'payloads', 'trust'] as const
