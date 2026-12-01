// The VibeGraph pane beside the chat, drawn from plain data (register.tsx reads
// the session's values and hands over callbacks). Five tabs: the Inbox (each
// waiting decision with Agree / Reject, which only the person can press), the
// Plan, the Map (one lens as an SVG where the surface draws one, its boxes and
// edges as text where it does not), a Thread's contract, and the Rules.
// "Open in VibeGraph" takes the viewer to the same place. No `$` here.
import type { Inbox, InboxItem, MapView, Tab, TextView, ThreadRow, ThreadView } from '../types'
import { LENSES, TAB_LABEL, TABS } from './state'

export type PaneData = {
  tab: Tab; inbox: Inbox | null; note: string | null; url: string | null; lens: string
  thread: ThreadView | null; threads: ThreadRow[]; filter: string; expanded: string[]; busy: string | null
  plan: TextView | null; map: MapView | null; rules: TextView | null
}
export type PaneActions = {
  openTab: (t: Tab) => void; press: (item: InboxItem, d: 'agree' | 'reject') => void; toggleMore: (id: string) => void
  refreshInbox: () => void; runSensors: () => void; planCheck: () => void; planShow: () => void
  pickLens: (l: string) => void; pickThread: (id: string) => void; setFilter: (v: string) => void
  rulesCheck: () => void; rulesList: () => void; openViewer: () => void
}

const MORE = 4
const SHOWN_THREADS = 12

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function paneTree(els: Record<string, any>, d: PaneData, act: PaneActions) {
  const { Box, Text, Button, Markdown, Code } = els
  const Svg = els.Svg
  const Input = els.Input
  const waiting = d.inbox?.items.filter((i) => i.decidable).length ?? 0
  let body: unknown = null

  if (d.tab === 'inbox') {
    const ib = d.inbox
    body = !ib ? <Text dimColor>Reading the inbox…</Text> : ib.error ? <Text>{ib.error}</Text> : (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>{waiting ? `Deciding as ${ib.person}, through this pane. Claude cannot press these.` : 'Nothing waits for a decision.'}</Text>
        {ib.items.filter((i) => i.decidable).map((i) => {
          const all = d.expanded.includes(i.id)
          return (
            <Box key={`item:${i.id}`} flexDirection="column">
              <Text bold>{i.title}</Text>
              {(all ? i.detail : i.detail.slice(0, MORE)).map((x) => <Text dimColor>{x}</Text>)}
              {d.busy === i.id ? <Text dimColor>deciding…</Text> : (
                <Box flexDirection="row" gap={1}>
                  <Button key={`agree:${i.id}`} label="Agree" variant="primary" onPress={() => act.press(i, 'agree')} />
                  <Button key={`reject:${i.id}`} label="Reject" onPress={() => act.press(i, 'reject')} />
                  {i.detail.length > MORE ? <Button key={`more:${i.id}`} label={all ? 'Show less' : 'Show all'} onPress={() => act.toggleMore(i.id)} /> : null}
                </Box>
              )}
            </Box>
          )
        })}
        {ib.items.filter((i) => !i.decidable).map((i) => <Text dimColor>{`· ${i.title}`}</Text>)}
        <Box flexDirection="row" gap={1}>
          <Button key="inbox:refresh" label="Refresh" onPress={() => act.refreshInbox()} />
          <Button key="inbox:sensors" label="Run the sensors" onPress={() => act.runSensors()} />
        </Box>
      </Box>
    )
  } else if (d.tab === 'plan') {
    const p = d.plan
    body = (
      <Box flexDirection="column" gap={1}>
        {!p ? <Text dimColor>Reading the plan…</Text> : p.error ? <Text>{p.error}</Text> : <Markdown text={p.text} />}
        <Box flexDirection="row" gap={1}>
          <Button key="plan:check" label="Check against the code" onPress={() => act.planCheck()} />
          <Button key="plan:show" label="The plan" onPress={() => act.planShow()} />
        </Box>
      </Box>
    )
  } else if (d.tab === 'map') {
    const m = d.map
    body = (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {LENSES.map((x) => <Button key={`lens:${x}`} label={x} variant={x === d.lens ? 'primary' : 'secondary'} onPress={() => act.pickLens(x)} />)}
        </Box>
        {!m ? <Text dimColor>Drawing the map…</Text> : m.error ? <Text>{m.error}</Text> : m.svg && Svg ? <Svg source={m.svg} alt={m.alt} isInteractive /> : <Markdown text={m.summaryMd} />}
        {m?.note ? <Text dimColor>{m.note}</Text> : null}
      </Box>
    )
  } else if (d.tab === 'thread') {
    const f = d.filter.toLowerCase()
    const shown = d.threads.filter((r) => !f || r.id.toLowerCase().includes(f) || r.label.toLowerCase().includes(f))
    body = (
      <Box flexDirection="column" gap={1}>
        {Input ? <Input key="thread:filter" placeholder="filter the threads" value={d.filter} onSubmit={(v: string) => act.setFilter(v)} /> : null}
        {!d.threads.length ? <Text dimColor>Reading the threads…</Text> : shown.slice(0, SHOWN_THREADS).map((r) => (
          <Button key={`thread:${r.id}`} label={r.label} variant={r.id === d.thread?.id ? 'primary' : 'secondary'} onPress={() => act.pickThread(r.id)} />
        ))}
        {shown.length > SHOWN_THREADS ? <Text dimColor>{`and ${shown.length - SHOWN_THREADS} more: filter to find one`}</Text> : null}
        {d.thread ? <Markdown text={d.thread.text} /> : null}
      </Box>
    )
  } else {
    const r = d.rules
    body = (
      <Box flexDirection="column" gap={1}>
        {!r ? <Text dimColor>Reading the rules…</Text> : r.error ? <Text>{r.error}</Text> : <Code source={r.text} language="text" wrap="wrap" />}
        <Box flexDirection="row" gap={1}>
          <Button key="rules:check" label="Check now" onPress={() => act.rulesCheck()} />
          <Button key="rules:list" label="The rules" onPress={() => act.rulesList()} />
        </Box>
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {TABS.map((x) => <Button key={`tab:${x}`} label={x === 'inbox' && waiting ? `Inbox (${waiting})` : TAB_LABEL[x]} variant={x === d.tab ? 'primary' : 'secondary'} onPress={() => act.openTab(x)} />)}
      </Box>
      {d.note ? <Text dimColor>{d.note}</Text> : null}
      {body}
      <Box flexDirection="row" gap={1}>
        <Button key="open-viewer" label="Open in VibeGraph" onPress={() => act.openViewer()} />
        {d.url ? <Text dimColor>{d.url}</Text> : null}
      </Box>
    </Box>
  )
}
