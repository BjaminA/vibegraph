// Promises reach a hooked session with the request (2026-12-18), chosen by
// group (src/server/promise_route.ts), and again at an edit to a file a group's
// promises name. Nothing for the session to start or choose: with a skill and
// the list on file, one project's sessions started the step in 1 of 16 runs,
// and the ones that did start it chose the promise that applied in 5 of 8.
//
// Confirmed promises only, each once per session (a compaction sends them
// again). `VG_PUSH_PROMISES=0` turns it off.
//
// And once more when the turn ends with code changed (`stopWithPromises`):
// sent with the request alone, the promise that applied reached 11 of 16
// sessions and changed 1; the same lines in the request itself changed 10. So
// the end of the turn asks for each one to be gone through against the
// change, once per promise per session. A promise is not checked: the ask
// holds the turn open once and judges nothing.
//
// That ask was read and answered in 12 of 12 sessions and changed none: each
// judged its finished work as already giving the promise. So the ask moves to
// before the first edit to a source file (`promisesBeforeEdit`, the `pre-edit`
// event on PreToolUse), while the design is open; the turn's end asks only
// for promises that were never put before an edit (a session that edits
// through the shell).
import { MAX_SENT, promiseGroups, routePromises } from "../../src/server/promise_route.ts";
import { TICKET_HEADING, confirmedPromises as confirmed } from "../../src/server/promise_ticket.ts";
import { tokenizeQuestion } from "../../src/server/thread_remit.ts";
import { editedFiles } from "./scope_rules_context.mjs";

const MIN_PROMPT = 40;

const quote = (xs) => xs.map((x) => `"${x}"`).join(", ");
function why(g) {
  const by = [g.files.length ? `the file ${g.files.join(", ")}` : null, g.terms.length ? `the words ${quote(g.terms)}` : null].filter(Boolean).join(" and ");
  return `${g.name}${by ? `, chosen by ${by}` : ""}`;
}
const lineOf = (p) => `- [${p.id}] ${p.text}${p.wrong ? ` (Broken looks like: ${p.wrong})` : ""}`;

function block(head, r, fresh, room) {
  const lines = [];
  let used = head.length + 160;
  for (const p of fresh) { const l = lineOf(p); if (used + l.length > room) break; lines.push(l); used += l.length + 1; }
  if (!lines.length) return null;
  const rest = r.all - lines.length;
  return { ids: fresh.slice(0, lines.length).map((p) => p.id),
    text: `${head}\n${lines.join("\n")}${rest > 0 ? `\n(${rest} more are written for other parts: \`vibegraph-knowledge promise list\`.)` : ""}` };
}

function send(state, trace, b, key) {
  state.promisesSent = [...new Set([...(state.promisesSent ?? []), ...b.ids])];
  trace[key] = b.ids;
  return b.text;
}

/** The block for this prompt, or null. Records what it sent. */
export function promisesForPrompt(absRoot, prompt, state, trace, room) {
  if (process.env.VG_PUSH_PROMISES === "0" || prompt.trim().length < MIN_PROMPT) return null;
  const all = confirmed(absRoot);
  if (!all.length) return null;
  const r = routePromises(all, { text: prompt, files: [...tokenizeQuestion(prompt).files] });
  const sent = new Set(state.promisesSent ?? []);
  const fresh = r.promises.filter((p) => !sent.has(p.id));
  if (!fresh.length) return null;
  // the request carries its promises already (promise_ticket.ts): they are in
  // the best place they can be, so no hook says them again in this session
  if (prompt.includes(TICKET_HEADING)) {
    const ids = fresh.map((p) => p.id);
    for (const k of ["promisesSent", "promisesPlanned", "promisesAsked"]) state[k] = [...new Set([...(state[k] ?? []), ...ids])];
    trace.promisesInRequest = ids;
    return null;
  }
  const head = `What this product owes the people who use it, in the part this request is about (${r.groups.map(why).join("; ")}; a choice by words, so it can be the wrong part). The request may not say these. Whatever you add or change must still leave the person with each one that applies:`;
  const b = block(head, r, fresh, room);
  return b ? send(state, trace, b, "promises") : null;
}

/** The note for an edit to a file a group's promises name, or null. */
export function promisesAfterEdit(input, { absRoot, state, trace }) {
  if (process.env.VG_PUSH_PROMISES === "0") return null;
  const files = editedFiles(input, absRoot).filter((f) => !f.startsWith(".vibegraph/"));
  if (!files.length) return null;
  const all = confirmed(absRoot);
  if (!all.length) return null;
  const r = routePromises(all, { text: "", files });
  const sent = new Set(state.promisesSent ?? []);
  const fresh = r.promises.filter((p) => !sent.has(p.id));
  if (!r.groups.some((g) => g.files.length) || !fresh.length) return null;
  const head = `This edit touched code that these promises to the product's users name (${r.groups.map(why).join("; ")}). They had not been given to this session. The person must still end up with each one that applies:`;
  const b = block(head, r, fresh, 3000);
  return b ? send(state, trace, b, "promisesAtEdit") : null;
}

/** The stop hook's result with the promises' ask. A stated-rule block goes
 *  first and alone; the ask comes when the turn would otherwise end, only
 *  when the working tree changed, and once per promise. */
export function stopWithPromises(raw, input, { absRoot, state, trace }, header, capped) {
  if (raw?.block || input.stop_hook_active || process.env.VG_PUSH_PROMISES === "0") return raw;
  const files = editedFiles({ tool_name: "Bash" }, absRoot).filter((f) => !f.startsWith(".vibegraph/") && !f.startsWith(".claude/"));
  if (!files.length) return raw;
  const all = confirmed(absRoot);
  if (!all.length) return raw;
  const asked = new Set([...(state.promisesAsked ?? []), ...(state.promisesPlanned ?? [])]), given = new Set(state.promisesSent ?? []);
  const near = new Set(routePromises(all, { text: "", files }).groups.filter((g) => g.files.length).map((g) => g.name));
  const byGroup = new Map(promiseGroups(all).flatMap((g) => g.promises.map((p) => [p.id, g.name])));
  const due = all.filter((p) => !asked.has(p.id) && (given.has(p.id) || near.has(byGroup.get(p.id)))).slice(0, MAX_SENT);
  if (!due.length) return raw;
  state.promisesAsked = [...(state.promisesAsked ?? []), ...due.map((p) => p.id)];
  trace.promisesAtStop = due.map((p) => p.id);
  const text = `Before finishing: this work changed code in a part of the product that owes its users the following. Go through each one against what you changed (${files.slice(0, 6).join(", ")}${files.length > 6 ? ", …" : ""}). Where one applies and a person using what you built would not be left with it, change the work so they are. Where one does not apply to this change, leave the code alone. Then finish, and say which applied and what you did about each.\n${due.map(lineOf).join("\n")}`;
  return { block: capped(`${header}\n${text}`) };
}

function holdFirstStep({ absRoot, state, trace }, header, capped) {
  if (state.promisesPlanned?.length) return null;
  const given = new Set(state.promisesSent ?? []);
  const due = confirmed(absRoot).filter((p) => given.has(p.id)).slice(0, MAX_SENT);
  if (!due.length) return null;
  state.promisesPlanned = due.map((p) => p.id);
  trace.promisesBeforeEdit = due.map((p) => p.id);
  const text = `This first step was held back once, before you read any code. The part of the product this request is about owes its users the following. The request does not say them; they are part of the request all the same, with the same standing as its own sentences. Before anything else, write one line for each: what this request must do so that a person using what you build is left with it, or that it has nothing to do with this request. Those lines are requirements of the task: investigate with them in mind, build them in (in what you build itself, not a caller, a later screen, a comment or a closing note), and cover each with a test. Then take your first step again.\n${due.map(lineOf).join("\n")}`;
  return { block: capped(`${header}\n${text}`) };
}

const SHELL_WRITE = /<<-?\s*['"\\]?\w|(^|[^0-9&>])>>?\s*[\w.\/"'$~]|\btee\b|\bsed\s+(-\w+\s+)*-i|\bperl\s+-\w*i|\bgit\s+apply\b|\bpatch\s|write_text\(|\.write\(|writeFileSync\(|Set-Content|Out-File|apply_patch/;
const NOT_CODE = /(^|\/)\.[^/]+\/|\.(md|txt|json|ya?ml|toml|lock|csv|log)$/i;

/** Before the first edit to a source file: refuse it once, with the promises
 *  the request's part owes (given at the prompt, or of a group that names the
 *  file), to be designed in before the code is written. Null lets the edit go. */
export function promisesBeforeEdit(input, { absRoot, state, trace }, header, capped) {
  if (process.env.VG_PUSH_PROMISES === "0") return null;
  // A session often writes its files through the shell (13 of 19 measured
  // used no edit tool at all), and what a command will write is not known
  // before it runs: a command with a write's shape is held back the same way,
  // with the promises the prompt was given, since no file is known to route by.
  // VG_PROMISE_HOLD=first holds the first tool call of any kind instead: a
  // session held at its first write had its code composed already (measured:
  // it sent the same code again), so the promises come before it reads.
  if (process.env.VG_PROMISE_HOLD === "first") return holdFirstStep({ absRoot, state, trace }, header, capped);
  const shell = input.tool_name === "Bash" || input.tool_name === "PowerShell";
  if (shell && !SHELL_WRITE.test(String(input.tool_input?.command ?? ""))) return null;
  const files = shell ? [] : editedFiles({ tool_name: input.tool_name, tool_input: input.tool_input }, absRoot).filter((f) => !NOT_CODE.test(f));
  if (!shell && !files.length) return null;
  const all = confirmed(absRoot);
  if (!all.length) return null;
  const planned = new Set(state.promisesPlanned ?? []), given = new Set(state.promisesSent ?? []);
  const near = new Set(routePromises(all, { text: "", files }).groups.filter((g) => g.files.length).map((g) => g.name));
  const byGroup = new Map(promiseGroups(all).flatMap((g) => g.promises.map((p) => [p.id, g.name])));
  const due = all.filter((p) => !planned.has(p.id) && (given.has(p.id) || near.has(byGroup.get(p.id)))).slice(0, MAX_SENT);
  if (!due.length) return null;
  state.promisesPlanned = [...planned, ...due.map((p) => p.id)];
  trace.promisesBeforeEdit = due.map((p) => p.id);
  const text = `This edit was held back once, before any code is written. The part of the product this request is about owes its users the following. The request does not say them; they are part of what done means here all the same. For each one, decide whether what you are about to build could leave a person without it. Where it could, what you build must itself give it to them (not a caller, a later screen, a comment or a note in your closing message): design that in now and cover it with a test. Where one has nothing to do with this work, leave it. Then make your change again.\n${due.map(lineOf).join("\n")}`;
  return { block: capped(`${header}\n${text}`) };
}
