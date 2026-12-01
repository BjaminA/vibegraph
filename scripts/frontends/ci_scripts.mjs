// The shell a GitHub workflow or a composite action runs (2026-10-30), read
// AS PART OF the file: the bash frontend parses it with everything outside its
// scripts blanked, so a node's line and column in the parsed text are its line
// and column in the YAML, the inline_scripts.mjs model (embedded_shell.mjs
// dispatches; the rewriter edits these scripts in place).
//
// What is read:
//   - a step's `run:`, when its shell is bash or sh: its own `shell:`, else
//     the job's or the workflow's `defaults: run: shell:`, else the runner's
//     default (pwsh on a literal Windows runner, bash on any other; a
//     `runs-on` the file computes is taken as bash and said so). A composite
//     action's step must name its shell (GitHub requires it);
//   - an INPUT an action is known to run as shell (SHELL_INPUTS: an ssh
//     deploy's `script:`, marked remote; a retry action's `command:`). Most
//     inputs are not shell (`node-version:`), so this is a table first;
//   - 2026-10-30: for an action the table does not name (not a local one, not
//     `docker://`), an input NAMED like a script (`script`, `run`, `command`,
//     `pre-command`, …) whose value READS as shell (every line a comment or a
//     command, none a `key: value`, a list bullet or a sentence), marked
//     `guessed`: read, never edited (embeddedEditProblem refuses it), since
//     whether the action runs it as shell is the action's own business.
// Each read as written: a literal block (`|`), a one-line plain scalar, a
// quoted one without escapes. Not read, each with its reason: another shell, a
// folded block (`>`, whose lines join), a plain scalar over several lines, a
// quoted script with escapes. A step's `uses: ./path` (a local action) is
// listed, for the hop to that action's thread.
//
// Imports `yaml`, which the package build compiles into this file's vendored
// copy (the frontends run as plain files, with no npm dependency but
// web-tree-sitter).

import { LineCounter, isAlias, isMap, isScalar, isSeq, parseDocument } from "yaml";

export const isWorkflowPath = (p) => /(^|[\\/])\.github[\\/]workflows[\\/][^\\/]+\.ya?ml$/i.test(String(p ?? ""));
export const isActionPath = (p) => /(^|[\\/])action\.ya?ml$/i.test(String(p ?? ""));
const SHELL = /^(bash|sh)(\s|$)/;
/** An input name a script goes by, for an action the table does not name. */
const SCRIPT_INPUT = /^(?:(?:pre|post|before|after|setup|build|test|deploy|install|inline)[-_]?)?(?:script|scripts|command|commands|cmd|run)$|^(?:inlineScript|shell)$/i;

/** Does a value read as shell, line by line? (A guess, for `guessed` inputs only.) */
export function readsAsShell(value) {
  const lines = String(value ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return false;
  return lines.every((l) => l.startsWith("#") || (
    /^[A-Za-z0-9_./~$"'({\[!-]/.test(l)
    && !/^[A-Za-z_][\w-]*:(\s|$)/.test(l)                // a `key: value` line
    && !/^[-*]\s/.test(l)                                  // a list bullet
    && !/^[A-Z][a-z]+(\s+[a-z][\w'-]*){3,}[.!?]?$/.test(l) // a sentence
    && !/^\{\s*"/.test(l)));                              // JSON
}

/** Actions whose input is a shell script, by name, and where it runs. */
export const SHELL_INPUTS = [
  { action: /^appleboy\/ssh-action@/i, input: "script", remote: true },
  { action: /^garygrossgarten\/github-action-ssh@/i, input: "command", remote: true },
  { action: /^nick-fields\/retry@/i, input: "command" },
  { action: /^Wandalen\/wretry\.action@/i, input: "command" },
  { action: /^azure\/cli@/i, input: "inlineScript" },
];

/** The scripts a workflow or composite action hands a POSIX shell, by
 *  character range; the steps not read with why; its triggers; its local
 *  `uses:`. `error` when the YAML does not parse. */
export function workflowScripts(text) {
  const empty = { scripts: [], skipped: [], on: [], uses: [] };
  const lc = new LineCounter();
  let doc;
  try { doc = parseDocument(text, { lineCounter: lc }); } catch (e) { return { ...empty, error: String(e?.message ?? e) }; }
  if (doc.errors.length) return { ...empty, error: doc.errors[0].message.split("\n")[0].replace(/[:\s]+$/, "") };
  const line = (offset) => lc.linePos(offset).line;
  const deref = (n) => (isAlias(n) ? n.resolve(doc) : n);
  const get = (map, key) => { const m = deref(map); return isMap(m) ? deref(m.items.find((p) => isScalar(p.key) && p.key.value === key)?.value) : undefined; };
  const str = (n) => (isScalar(n) && n.value !== null && n.value !== undefined ? String(n.value) : null);
  const shellOf = (n) => str(get(get(get(n, "defaults"), "run"), "shell"));
  const scripts = [], skipped = [], uses = [];

  // a scalar's character range as written, or why it is not read
  const rangeOf = (n) => {
    if (!isScalar(n) || typeof n.value !== "string" || !n.range) return { skip: "it is not a string" };
    if (n.type === "BLOCK_LITERAL") {
      const nl = text.indexOf("\n", n.range[0]);
      return nl < 0 || nl + 1 >= n.range[1] ? { empty: true } : { start: nl + 1, end: n.range[1] };
    }
    if (n.type === "PLAIN") return text.slice(n.range[0], n.range[1]).includes("\n") ? { skip: "a plain scalar over several lines is folded into one" } : { start: n.range[0], end: n.range[1] };
    if (n.type === "QUOTE_DOUBLE" || n.type === "QUOTE_SINGLE") {
      const start = n.range[0] + 1, end = n.range[1] - 1;
      return text.slice(start, end) !== n.value ? { skip: "a quoted script with escapes is not the text it runs" } : { start, end };
    }
    return { skip: "a folded block (`>`) joins its lines" };
  };

  const readSteps = (job, steps, opts) => (isSeq(steps) ? steps.items : []).forEach((raw, step) => {
    const st = deref(raw);
    const name = str(get(st, "name")) ?? undefined;
    const usesValue = str(get(st, "uses"));
    if (usesValue?.startsWith("./")) uses.push({ job, step, line: line(get(st, "uses").range[0]), ref: usesValue });
    const at = { job, step, ...(name ? { name } : {}) };
    const add = (n, extra) => {
      const r = rangeOf(n);
      const lineNo = n?.range ? line(n.range[0]) : 0;
      if (r.skip) return skipped.push({ ...at, ...(extra.input ? { input: extra.input } : {}), line: lineNo, reason: r.skip });
      if (r.empty) return null;
      return scripts.push({ ...at, ...extra, start: r.start, end: r.end, line: line(r.start), endLine: line(Math.max(r.start, r.end - 1)) });
    };
    const run = get(st, "run");
    if (run) {
      const own = str(get(st, "shell")) ?? opts.shell;
      if (opts.composite && !str(get(st, "shell"))) skipped.push({ ...at, line: run.range ? line(run.range[0]) : 0, reason: "a composite action's step names no shell" });
      else {
        const computed = !own && opts.runsOnComputed;
        const shell = own ?? (opts.windows ? "pwsh" : "bash");
        if (!SHELL.test(shell)) skipped.push({ ...at, line: run.range ? line(run.range[0]) : 0, reason: `its shell is ${shell.split(/\s/)[0]}, not bash or sh` });
        else add(run, { shell: shell.split(/\s/)[0], ...(computed ? { assumedShell: true } : {}) });
      }
    }
    // an input the action runs as shell
    let known = false;
    for (const s of SHELL_INPUTS) {
      if (!usesValue || !s.action.test(usesValue)) continue;
      known = true;
      const v = get(get(st, "with"), s.input);
      if (v) add(v, { shell: "bash", input: s.input, action: usesValue.split("@")[0], ...(s.remote ? { remote: true } : {}) });
    }
    // an action no table names: an input named like a script whose value reads as shell
    const withMap = deref(get(st, "with"));
    if (usesValue && !known && !usesValue.startsWith("./") && !usesValue.startsWith("docker://") && isMap(withMap)) {
      for (const p of withMap.items) {
        const key = isScalar(p.key) ? String(p.key.value) : "";
        const v = deref(p.value);
        if (!SCRIPT_INPUT.test(key) || !isScalar(v) || typeof v.value !== "string" || !readsAsShell(v.value)) continue;
        // a script is a block (`|`), or one line with shell syntax or a path to run: a bare
        // `command: deploy` is more often the action's own CLI arguments (a field review's copy)
        if (v.type !== "BLOCK_LITERAL" && !/&&|\|\||[|;>]|\$\(|^\.{0,2}\//.test(v.value.trim())) continue;
        add(v, { shell: "bash", input: key, action: usesValue.split("@")[0], guessed: true });
      }
    }
  });

  const root = doc.contents;
  const onNode = get(root, "on");
  const on = str(onNode) ? [str(onNode)] : isSeq(onNode) ? onNode.items.map(str).filter(Boolean) : isMap(onNode) ? onNode.items.map((p) => String(p.key.value)) : [];
  const runs = get(root, "runs");
  if (runs && str(get(runs, "using")) === "composite") {
    readSteps("runs", get(runs, "steps"), { composite: true });
    return { scripts, skipped, on: [], uses, composite: true };
  }
  const wfShell = shellOf(root);
  const jobs = get(root, "jobs");
  for (const jp of isMap(jobs) ? jobs.items : []) {
    const jv = deref(jp.value);
    const runsOn = str(get(jv, "runs-on"));
    const literal = !!runsOn && !/\$\{\{/.test(runsOn);
    readSteps(String(jp.key.value), get(jv, "steps"), { shell: shellOf(jv) ?? wfShell, windows: literal && /windows/i.test(runsOn), runsOnComputed: !literal });
  }
  return { scripts, skipped, on, uses };
}

/** A `${{ … }}` GitHub substitutes before the shell starts, masked to a
 *  same-length `$___…`: a value nothing static can know (in command position,
 *  a dynamic call), never a command or text bash would choke on. */
export const EXPRESSION = /\$\{\{[^\n]*?\}\}/g;
export const maskExpression = (s) => `$${"_".repeat(s.length - 1)}`;

/** A name the masking made, not one the script reads. */
export const isMaskedName = (name) => /^_+$/.test(String(name ?? ""));
