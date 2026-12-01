// The pane under `claude plugin test` (run by scripts/dev/mod_plugin_test.mjs,
// which installs a copy whose install.ts names a fake CLI: read `vgk`, decide
// `vgk-decide`, project `/p`). Each `process.run` is answered here, so the
// test sees every command line the pane would run. Not installed with the mod.
import { expect, test } from 'claude-code/testing'

const PANE = { plugin: 'vibegraph-control', component: 'Pane', requestId: 'vibegraph', props: { title: 'VibeGraph', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } } as const
const ITEM = { id: 'plan:processes:archiver', kind: 'plan', title: 'new plan process archiver', detail: ['{"id":"archiver"}'], decidable: true, stamp: 'qabc' }

function cli(calls: string[][]) {
  return (_: unknown, e: { argv: readonly string[] }) => {
    calls.push([...e.argv])
    const a = ` ${e.argv.join(' ')} `
    const out = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '' } })
    if (/ inbox (agree|reject) /.test(a)) return out(JSON.stringify({ who: 'Ada', via: 'pane', results: [{ id: ITEM.id, ok: true, detail: 'agree processes/archiver' }] }))
    if (a.includes(' inbox ')) return out(JSON.stringify({ person: 'Ada', items: calls.some((c) => c.includes('agree')) ? [] : [ITEM] }))
    if (a.includes(' architecture ')) return out(JSON.stringify({ lens: 'overview', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', alt: 'Architecture map, overview lens: 1 boxes, 0 edges', summaryMd: '**overview lens: 1 box, 0 edges**' }))
    if (a.includes(' show ')) return out(JSON.stringify({ url: 'http://127.0.0.1:4200', delivered: 1, opened: false }))
    return out('the plan')
  }
}

function engine(on: any, calls: string[][]) {
  on('process.run', cli(calls))
  on('command.register', () => ({ value: { command: 'vibegraph-control' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__vibegraph-control__show' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
}

test('the command opens the pane on the inbox; a press decides through the pane door', async ($, on) => {
  const calls: string[][] = []
  engine(on, calls)
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const r = await $.command.run({ command: 'vibegraph-control', args: '' } as any)
  expect(r.text).toMatch(/1 decision waits/)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await ui.find({ type: 'Text', text: /Deciding as Ada/ })).toBeTruthy()
  expect(calls.some((c) => c.includes('--via'))).toBe(false)
  await ui.press({ key: `agree:${ITEM.id}` })
  expect(calls.find((c) => c.includes('agree'))).toEqual(['vgk-decide', 'inbox', 'agree', ITEM.id, '--via', 'pane', '--expect', 'qabc', '--json', '--root', '/p'])
  expect(await ui.find({ type: 'Text', text: /agreed: agree processes\/archiver/ })).toBeTruthy()
  await ui.unmount()
})

test('the show tool moves the pane and the viewer, and decides nothing', async ($, on) => {
  const calls: string[][] = []
  engine(on, calls)
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const r = await $.tool.call({ tool: 'mcp__vibegraph-control__show', target: 'map:flows' } as any)
  expect(String((r as any).result ?? (r as any).text)).toMatch(/the pane shows the map \(flows lens\)/)
  expect(calls.some((c) => c.includes('agree') || c.includes('reject') || c.includes('--via'))).toBe(false)
  expect(calls.some((c) => c[1] === 'show' && c[2] === 'map:flows')).toBe(true)
  expect(calls.some((c) => c[1] === 'architecture' && c[3] === 'flows')).toBe(true)
})

test('the guard refuses a decision typed as a command; the agent doors pass', async ($, on) => {
  const calls: string[][] = []
  engine(on, calls)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const no = await $.tool.call({ tool: 'Bash', command: 'vgk inbox agree rule:c1' } as any)
  expect((no as any).isError || (no as any).deny).toBeTruthy()
  expect(String((no as any).text ?? (no as any).deny)).toMatch(/person's step/)
  const yes = await $.tool.call({ tool: 'Bash', command: 'vgk plan edit --as agent add processes p' } as any)
  expect((yes as any).isError).toBeFalsy()
})

test('the map is an Svg where the surface draws one, and never where it does not', async ($, on) => {
  const calls: string[][] = []
  engine(on, calls)
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.tool.call({ tool: 'mcp__vibegraph-control__show', target: 'map' } as any)
  const vs = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await vs.find({ type: 'Svg' }))?.props.alt).toBe('Architecture map, overview lens: 1 boxes, 0 edges')
  await vs.unmount()
  // the terminal has no Svg: the boxes and edges are drawn as Markdown instead
  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await term.find({ type: 'Svg' })).toBeFalsy()
  expect(await term.find({ type: 'Button', key: 'lens:overview' })).toBeTruthy()
  await term.unmount()
})
