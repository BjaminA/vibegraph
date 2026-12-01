// The values the VibeGraph pane keeps for the session (`$.state`).
export type Tab = 'inbox' | 'plan' | 'map' | 'thread' | 'rules'
export type InboxItem = { id: string; kind: string; title: string; detail: string[]; decidable: boolean; stamp?: string }
export type Inbox = { person: string; items: InboxItem[]; error?: string }
export type MapView = { lens: string; svg: string | null; alt: string; summaryMd: string; note?: string; error?: string }
export type ThreadView = { id: string; text: string }
export type ThreadRow = { id: string; label: string }
export type TextView = { text: string; error?: string }

declare module 'claude-code' {
  interface PluginState {
    'vibegraph-control': {
      active: boolean
      tab: Tab
      inbox: Shaped<Inbox | null>
      plan: Shaped<TextView | null>
      rules: Shaped<TextView | null>
      map: Shaped<MapView | null>
      lens: string
      thread: Shaped<ThreadView | null>
      threads: Shaped<ThreadRow[]>
      busy: string | null
      notice: string | null
      expanded: Shaped<string[]>
      viewer: string | null
      follow: boolean
      filter: string
    }
  }
}
