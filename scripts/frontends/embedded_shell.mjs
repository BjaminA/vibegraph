// SHELL INSIDE ANOTHER FILE (2026-10-30), one door for every host: a GitHub
// workflow and a composite action (ci_scripts.mjs), a Dockerfile, a Procfile
// and a systemd unit (launch_scripts.mjs). Each host gives character ranges;
// this module blanks everything else (lines and columns kept, the
// inline_scripts.mjs model), so the bash frontend parses the file as the shell
// it runs, and the rewriter edits those ranges in place. The bash builder,
// the rewriter, the walk and the server all ask here.
//
// The edit check is one rule for every host: after an edit, the file must still
// read (YAML must parse), hold the same scripts, and be byte-identical outside
// the edited one, every other script included. An exec form (JSON) is read and
// never edited.

import { EXPRESSION, isActionPath, isMaskedName, isWorkflowPath, maskExpression, workflowScripts } from "./ci_scripts.mjs";
import { execFormAsWords, launchHostOf, launchScripts } from "./launch_scripts.mjs";

export { isMaskedName };
const YAML_HOSTS = new Set(["github-workflow", "github-action"]);

/** The host a path names, or null: a workflow, a composite action, a launcher. */
export function embeddedHostOf(p) {
  if (isWorkflowPath(p)) return "github-workflow";
  if (isActionPath(p)) return "github-action";
  return launchHostOf(p);
}

/** { scripts, skipped, on?, uses?, error? }: a script's `part` (launchers) or
 *  `job`/`step`/`input` (YAML) says which it is. A file whose YAML is not a
 *  composite action yields nothing for the "github-action" host. */
export function embeddedScripts(host, text) {
  if (YAML_HOSTS.has(host)) {
    const r = workflowScripts(text);
    if (host === "github-action" && !r.composite && !r.error) return { scripts: [], skipped: [], on: [], uses: [] };
    return r;
  }
  return launchScripts(host, text);
}

/** The file with everything outside its scripts blanked: same length, same lines. */
export function embeddedSource(host, text, scripts = embeddedScripts(host, text).scripts) {
  const chars = text.split("");
  let at = 0;
  const blank = (from, to) => { for (let i = from; i < to; i++) if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = " "; };
  for (const s of [...scripts].sort((a, b) => a.start - b.start)) {
    blank(at, s.start);
    const body = text.slice(s.start, s.end);
    if (s.form === "exec") { const words = execFormAsWords(body); for (let i = 0; i < words.length; i++) chars[s.start + i] = words[i]; }
    else if (YAML_HOSTS.has(host)) for (const m of body.matchAll(EXPRESSION)) for (let i = 0; i < m[0].length; i++) chars[s.start + m.index + i] = i === 0 ? "$" : "_";
    at = s.end;
  }
  blank(at, chars.length);
  return chars.join("");
}

/** Each `${{ … }}` in a YAML host's scripts: its line, its masked stand-in, the file's text. */
export function embeddedExpressions(host, text, scripts) {
  if (!YAML_HOSTS.has(host)) return [];
  const out = [];
  for (const s of scripts) {
    for (const m of text.slice(s.start, s.end).matchAll(EXPRESSION)) {
      let line = 1;
      for (let i = 0; i < s.start + m.index; i++) if (text.charCodeAt(i) === 10) line++;
      out.push({ line, masked: maskExpression(m[0]), original: m[0] });
    }
  }
  return out;
}

const keyOf = (s) => s.part ?? `${s.job}/${s.step}${s.input ? `/${s.input}` : ""}`;
const skeleton = (text, scripts) => { let out = "", at = 0; for (const s of [...scripts].sort((a, b) => a.start - b.start)) { out += `${text.slice(at, s.start)}\u0000`; at = s.end; } return out + text.slice(at); };

/** Why an edit of the script holding `line` broke the file, or null. */
export function embeddedEditProblem(host, before, after, line) {
  const a = embeddedScripts(host, before), b = embeddedScripts(host, after);
  if (b.error) return `the edit breaks the ${YAML_HOSTS.has(host) ? "file's YAML" : "file"}: ${b.error}`;
  const edited = a.scripts.findIndex((s) => line >= s.line && line <= s.endLine);
  if (edited < 0) return "the edit is not inside a script the file runs";
  if (a.scripts[edited].form === "exec") return "an exec form is JSON: it is read, not edited";
  if (a.scripts[edited].guessed) return `the input \`${a.scripts[edited].input}\` of ${a.scripts[edited].action} is only guessed to be shell (no table names the action): it is read, not edited`;
  if (a.scripts.length !== b.scripts.length) return "the edit changes which scripts the file holds";
  if (skeleton(before, a.scripts) !== skeleton(after, b.scripts)) return "the edit reaches outside the script, into the file around it";
  for (let i = 0; i < a.scripts.length; i++) {
    if (i === edited) continue;
    if (before.slice(a.scripts[i].start, a.scripts[i].end) !== after.slice(b.scripts[i].start, b.scripts[i].end)) return `the edit changes another script (${keyOf(a.scripts[i])}) too`;
  }
  return null;
}
