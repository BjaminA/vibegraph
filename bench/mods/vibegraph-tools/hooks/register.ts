// The tools arm's one mod (bench/hypotheses/h006-tools-arm.md): VibeGraph as
// tools the model calls when it decides to, and nothing else. `session.start`
// reads `.vibegraph/` and registers tools; every call goes to `vgb-tool`, which
// records it and runs `vibegraph pull`, so a result is what the push hooks would
// have sent (test:pull). No prompt.compose, no prompt.submit, no context of any
// kind, and a description says what a tool returns, never when to call it: a
// description that says "call this before editing" is push wearing a tool's
// clothes. isDeferred is false so the schema is listed from the start: the
// hypothesis is pull against push, and ToolSearch friction is a separate variable
// that would lower the call rate for a reason unrelated to it (h006).

import type { Register } from 'claude-code'

const PREFIX = 'mcp__vibegraph-tools__'
/** `$.process.run` kills a child at 30 s unless told; this is the post-edit hook's limit. */
const TIMEOUT_MS = 120_000

type Schema = Record<string, unknown>
const text = (description: string) => ({ type: 'string', description })
const asked = (name: string, description: string): Schema => ({ type: 'object', properties: { [name]: text(description) }, required: [name] })
const SPEC_INPUT: Schema = { type: 'object', properties: { thread: text('A file, symbol or entry point: list only the calls on its threads') } }

const ALWAYS = [
  { name: 'vibegraph_threads', description: 'The threads through a file or symbol, and their contracts.', inputSchema: asked('query', 'A file, a symbol or an entry point') },
  { name: 'vibegraph_payload', description: 'What the thread contracts say crosses a call site or boundary.', inputSchema: asked('query', 'A call or boundary, as the code spells it') },
]
const WITH_RULES = [
  { name: 'vibegraph_rules', description: 'The stated rules that anchor to a file, function or thread, each with its reason and its check.', inputSchema: asked('query', 'A file, a function or an entry point') },
  { name: 'vibegraph_check', description: 'The stated rules checked over the current tree: verdicts with reasons.', inputSchema: { type: 'object', properties: {} } },
]
const WITH_PLAN = { name: 'vibegraph_plan', description: "The open plan's objective and scope lines.", inputSchema: { type: 'object', properties: {} } }
const SPEC_TOOL = { name: 'vibegraph_spec', description: 'The ratified software spec summary for a tool.', inputSchema: { ...asked('name', 'The tool, as its spec names it') } }

/** The spec's own tool name, as a tool name may spell it. */
const specToolName = (tool: string) => `vibegraph_spec_${tool.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`

export const register: Register = (on) => {
  /** tool name -> the software tool its spec is for, for the per-spec tools. */
  const specFor = new Map<string, string>()

  on('session.start', async ($, e, next) => {
    const dir = `${e.cwd}/.vibegraph`
    const has = (p: string) => $.fs.exists(`${dir}/${p}`)
    const specs: string[] = []
    if (await has('software')) {
      for (const f of await $.fs.list(`${dir}/software`)) {
        if (f.kind !== 'file' || !f.name.endsWith('.json')) continue
        try {
          const s = JSON.parse(await $.fs.read(`${dir}/software/${f.name}`)) as { tool?: string; status?: string }
          if (s.status === 'ratified' && s.tool) specs.push(s.tool)
        } catch { /* a spec that does not read is not ratified here */ }
      }
    }
    const tools = [
      ...ALWAYS,
      ...((await has('constraints.json')) ? WITH_RULES : []),
      ...((await has('plan.json')) ? [WITH_PLAN] : []),
      ...(specs.length ? [SPEC_TOOL] : []),
    ]
    for (const t of tools) await $.tool.register({ ...t, isDeferred: false })
    for (const tool of specs) {
      const name = specToolName(tool)
      specFor.set(name, tool)
      await $.tool.register({ name, description: `The ratified software spec summary for ${tool}.`, inputSchema: SPEC_INPUT, isDeferred: false })
    }
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const called = String(e.tool)
    if (!called.startsWith(PREFIX)) return next(e)
    const name = called.slice(PREFIX.length)
    const a = e as unknown as { query?: unknown; name?: unknown; thread?: unknown }
    const named = specFor.get(name)
    const pull = named || name === 'vibegraph_spec' ? 'spec' : name.replace('vibegraph_', '')
    const input = pull === 'spec' ? { tool: named ?? a.name, ...(a.thread ? { thread: a.thread } : {}) } : a.query !== undefined ? { query: a.query } : {}
    try {
      const r = await $.process.run(['vgb-tool', pull, JSON.stringify(input)], { timeoutMs: TIMEOUT_MS })
      if (r.exitCode !== 0) return { deny: `VibeGraph could not answer (exit ${r.exitCode}): ${r.stderr.slice(0, 400)}` }
      return { result: r.isStdoutTruncated ? `${r.stdout}\n(cut at 4 MiB)` : r.stdout }
    } catch (err) {
      return { deny: `VibeGraph did not answer: ${String(err).slice(0, 300)}` }
    }
  })
}
