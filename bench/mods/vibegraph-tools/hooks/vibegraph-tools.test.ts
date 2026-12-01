// The mod under `claude plugin test` (run in the bench image: test:mod-tools). The
// test environment has no fs or process, so each hook here stands for the engine,
// and a seeded `.vibegraph/` is what `fs.*` answers. Parity is a chain of two
// links: test:pull proves `vibegraph pull` returns what the hooks send, with the
// real hooks; this proves the mod hands the model exactly what `pull` returned,
// byte for byte, and asks it for the right thing.
import { expect, test } from 'claude-code/testing'

const CWD = '/work'
const P = 'mcp__vibegraph-tools__'
const SPEC = (tool: string, status: string) => JSON.stringify({ tool, status })
const FULL: Record<string, string> = {
  [`${CWD}/.vibegraph/constraints.json`]: '{}',
  [`${CWD}/.vibegraph/plan.json`]: '{}',
  [`${CWD}/.vibegraph/software/ledgerbox.json`]: SPEC('ledgerbox', 'ratified'),
  [`${CWD}/.vibegraph/software/Other-Tool.json`]: SPEC('Other-Tool', 'ratified'),
  [`${CWD}/.vibegraph/software/draft.json`]: SPEC('draft', 'draft'),
}

type Run = { exitCode?: number; stdout?: string; stderr?: string; isStdoutTruncated?: boolean } | 'reject'

function engine(on: any, seed: Record<string, string>, run: (argv: readonly string[]) => Run = () => ({})) {
  const registered: Array<{ name: string; description: string; isDeferred?: boolean }> = []
  const calls: string[][] = []
  const dirs = (p: string) => Object.keys(seed).some((k) => k.startsWith(`${p}/`))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: e.path in seed || dirs(e.path) }))
  on('fs.list', (_: unknown, e: { path: string }) => ({ value: Object.keys(seed).filter((k) => k.startsWith(`${e.path}/`)).map((k) => ({ name: k.slice(e.path.length + 1), kind: 'file', size: 1, mtimeMs: 0, isLink: false })) }))
  on('fs.read', (_: unknown, e: { path: string }) => ({ value: seed[e.path] }))
  on('tool.register', (_: unknown, e: { name: string; description: string; isDeferred?: boolean }) => { registered.push(e); return { value: { tool: `${P}${e.name}` } } })
  on('process.run', (_: unknown, e: { argv: readonly string[]; init?: { timeoutMs?: number } }) => {
    calls.push([...e.argv, `timeout=${e.init?.timeoutMs}`])
    const r = run(e.argv)
    if (r === 'reject') throw new Error('timed out')
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...r } }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: 'beneath' }))
  return { registered, calls }
}

const start = ($: any) => $.session.start({ cwd: CWD, surface: null, isInteractive: false })

test('the surface comes from .vibegraph/: every tool, one per ratified spec, none for a draft', async ($, on) => {
  const { registered } = engine(on, FULL)
  await start($)
  expect(registered.map((t) => t.name).sort()).toEqual(['vibegraph_check', 'vibegraph_payload', 'vibegraph_plan', 'vibegraph_rules', 'vibegraph_spec', 'vibegraph_spec_ledgerbox', 'vibegraph_spec_other_tool', 'vibegraph_threads'])
})

test('a repository with nothing stated gets nothing the hooks would not send', async ($, on) => {
  const { registered } = engine(on, {})
  await start($)
  expect(registered.map((t) => t.name).sort()).toEqual(['vibegraph_payload', 'vibegraph_threads'])
})

test('a description says what a tool returns, never when to call it, and every schema is listed up front', async ($, on) => {
  const { registered } = engine(on, FULL)
  await start($)
  for (const t of registered) {
    expect(t.description).not.toMatch(/\b(before|always|must|should|first|call this|use this|remember|important)\b/i)
    expect(t.description.split('\n').length).toBe(1)
    expect(t.isDeferred).toBe(false)
  }
})

test('each tool asks pull for the right thing and hands back its output byte for byte', async ($, on) => {
  const OUT = 'line one\n  - [x] keeps its spacing  \n\ntrailing newline\n'
  const { calls } = engine(on, FULL, () => ({ stdout: OUT }))
  await start($)
  const cases: Array<[string, Record<string, unknown>, string[]]> = [
    ['vibegraph_threads', { query: 'app.py' }, ['threads', '{"query":"app.py"}']],
    ['vibegraph_rules', { query: 'load' }, ['rules', '{"query":"load"}']],
    ['vibegraph_payload', { query: 'db.get' }, ['payload', '{"query":"db.get"}']],
    ['vibegraph_check', {}, ['check', '{}']],
    ['vibegraph_plan', {}, ['plan', '{}']],
    ['vibegraph_spec', { name: 'ledgerbox' }, ['spec', '{"tool":"ledgerbox"}']],
    ['vibegraph_spec', { name: 'ledgerbox', thread: 'app.py' }, ['spec', '{"tool":"ledgerbox","thread":"app.py"}']],
    ['vibegraph_spec_other_tool', {}, ['spec', '{"tool":"Other-Tool"}']],
  ]
  for (const [tool, input, argv] of cases) {
    const r = await $.tool.call({ tool: `${P}${tool}`, ...input } as any)
    expect((r as any).result).toBe(OUT)
    expect(calls.at(-1)).toEqual(['vgb-tool', ...argv, 'timeout=120000'])
  }
})

test('a failure is said to the model, never an empty result', async ($, on) => {
  let mode: Run = { exitCode: 1, stderr: 'parse failed' }
  engine(on, FULL, () => mode)
  await start($)
  const call = () => $.tool.call({ tool: `${P}vibegraph_threads`, query: 'x' } as any) as any
  expect((await call()).deny).toMatch(/could not answer \(exit 1\): parse failed/)
  mode = 'reject'
  expect((await call()).deny).toMatch(/did not answer/)
  mode = { stdout: 'head', isStdoutTruncated: true }
  expect((await call()).result).toBe('head\n(cut at 4 MiB)')
})

test('every other tool goes by untouched', async ($, on) => {
  const { calls } = engine(on, FULL)
  await start($)
  const r = await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect((r as any).result).toBe('beneath')
  expect(calls.length).toBe(0)
})
