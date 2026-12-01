// THE GUARD. A decision is the person's: the pane's buttons are the door, and
// this session's model must not walk through it by typing the pane's command
// itself or by taking off the marks that say Claude is running. A tool call
// that would is refused, with what to do instead. Pure and synchronous, so it
// cannot fail half way. A speed bump, said as one: a script written to disk
// and run later is not this session's tool call.

const DOOR: ReadonlyArray<[RegExp, string]> = [
  [/\binbox\s+(agree|reject)\b/, 'deciding an inbox item'],
  [/\bplan\s+scope\s+(agree|drop)\b/, 'deciding a plan scope line'],
  [/\bsources\s+(trust|distrust)\b/, 'confirming a document'],
  [/VG_DECISION_VIA/, "the pane's marker"],
  [/--via[\s=]+['"]?pane\b/, "the pane's door"],
  [/VG_PERSON_NO_TTY/, "a person's-own-script escape"],
  [/-u\s+['"]?CLAUDE(CODE|_CODE_ENTRYPOINT)\b/, "removing Claude's mark"],
  [/\bCLAUDE(CODE|_CODE_ENTRYPOINT)\s*=/, "changing Claude's mark"],
  [/\bunset\s+[^;&|\n]*CLAUDE(CODE|_CODE_ENTRYPOINT)\b/, "removing Claude's mark"],
  [/\$env:CLAUDE(CODE|_CODE_ENTRYPOINT)\b/i, "changing Claude's mark"],
  [/Env:\\?CLAUDE(CODE|_CODE_ENTRYPOINT)\b/i, "changing Claude's mark"],
]

const SHELLS = new Set(['Bash', 'PowerShell'])
const WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])

/** What a tool call would do that is the person's, or null. */
export function personsStepIn(tool: string, input: Record<string, unknown>): string | null {
  const texts: string[] = []
  if (SHELLS.has(tool)) texts.push(String(input.command ?? ''))
  else if (WRITERS.has(tool)) {
    for (const k of ['content', 'new_string', 'new_source']) if (typeof input[k] === 'string') texts.push(input[k] as string)
    for (const ed of Array.isArray(input.edits) ? input.edits : []) if (ed && typeof (ed as { new_string?: unknown }).new_string === 'string') texts.push((ed as { new_string: string }).new_string)
  } else return null
  for (const t of texts) {
    for (const [re, what] of DOOR) {
      if (!re.test(t)) continue
      // a file that only reads the inbox (`inbox --json`) or names the
      // command in prose is not deciding: only a shell runs it
      if ((what === 'deciding an inbox item' || what === 'deciding a plan scope line' || what === 'confirming a document') && !SHELLS.has(tool)) continue
      return what
    }
  }
  return null
}

export function refusal(what: string): string {
  return `VibeGraph: ${what} is the person's step, taken with a press in the VibeGraph pane (/vibegraph-control), never by Claude. Propose instead (plan edit --as agent, vibegraph_plan_edit, plan scope add, vibegraph_plan_scope, constraint propose, constraints add --as agent) and tell the person what waits in the pane.`
}
