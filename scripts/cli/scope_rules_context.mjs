// h011 (2026-11-09): a stated rule whose scope names a file an edit just
// touched reaches the session at that edit, when nothing gave it before.
//
// The prompt hook finds rules through the threads a prompt routes to, and
// session-start lists only the first few, so a rule scoped to files no
// thread walks (`docs/` holds Markdown, which no thread walks) never reached
// a hooked session: on the bench's D1 task such a rule was broken in 15 of 16
// hooks runs and 0 of 16 runs that read the rules as a README. The post-edit
// hook knows what an edit touched, so it says the rule there, once per rule
// per session, as session-start prints it. It never blocks (no check is
// added). The pull twin is h008 (pull.mjs). `VG_PUSH_SCOPE=0` turns it off.

import { isAbsolute, relative, resolve } from "node:path";
import { statedRules, statedScopeFiles } from "../../src/server/constraint_store.ts";
import { workingTreeDelta } from "./check.mjs";

/** The room this note may take inside one post-edit context. */
const ROOM = 4000;

/** The files an edit touched, project-relative; a shell command's are the working tree's changes. */
export function editedFiles(input, absRoot) {
  if (input.tool_name === "Bash" || input.tool_name === "PowerShell") {
    try { return workingTreeDelta(absRoot).entries.map((e) => e.file); } catch { return []; }
  }
  const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (typeof target !== "string") return [];
  const rel = relative(absRoot, isAbsolute(target) ? target : resolve(absRoot, target)).split("\\").join("/");
  return rel.startsWith("..") ? [] : [rel];
}

/** One rule as session-start's orientation prints it. */
function ruleLine(c) {
  const checks = [...(c.checks ?? []), ...(c.check ? [c.check] : [])].map((x) => x?.rule).filter(Boolean);
  const who = c.source && c.source !== "human" ? ` · ${c.source}-stated` : "";
  const text = c.text.length > 240 ? `${c.text.slice(0, 237)}…` : c.text;
  return `- [${c.id} · ${c.kind}${who}] ${text}${checks.length ? ` (checked: ${checks.join(", ")})` : ""}`;
}

/** Session-start's result, unchanged; records the rules its orientation listed
 *  (read from the text sent, so a cap that cut the list is honoured) in
 *  `state.listedRules`, so an edit does not say them a second time. */
export function noteListedRules(raw, state) {
  const text = raw?.json?.hookSpecificOutput?.additionalContext;
  if (typeof text !== "string") return raw;
  const lines = [...text.matchAll(/^- \[([A-Za-z0-9_.-]+) · .*$/gm)];
  state.listedRules = lines.map((m) => m[1]);
  // h012a: the ones given WHOLE (the orientation cuts a long rule with "…"): only those need no repeat at the prompt
  state.listedWhole = lines.filter((m) => !/…( \(checked: [^)]*\))?$/.test(m[0])).map((m) => m[1]);
  return raw;
}

/** The note for this edit, or null; records the rules it gives in `state.rules`. */
export function scopeRulesAfterEdit(input, { absRoot, constraints, state }) {
  if (process.env.VG_PUSH_SCOPE === "0") return null;
  const sent = new Set([...(state.rules ?? []), ...(state.listedRules ?? [])]);
  // Rules scoped to files: an `all` rule is the prompt hook's to send.
  const waiting = statedRules(constraints).filter((c) => !c.scope?.all && (c.scope?.files ?? []).length && !sent.has(c.id));
  if (!waiting.length) return null;
  const files = editedFiles(input, absRoot).filter((f) => !f.startsWith(".vibegraph/"));
  if (!files.length) return null;
  const lines = [], named = new Set(), given = [];
  let used = 0;
  for (const c of waiting) {
    const hit = statedScopeFiles(c, files);
    if (!hit.length) continue;
    const line = ruleLine(c);
    if (used + line.length > ROOM) break; // the rest wait for the next edit
    lines.push(line); used += line.length; given.push(c.id);
    for (const f of hit) named.add(f);
  }
  if (!lines.length) return null;
  // `rules` is the prompt hook's record too: a rule given here is not sent again
  // there (the listed ones stay out of it, so the prompt still sends their reasons)
  state.rules = [...new Set([...(state.rules ?? []), ...given])];
  const where = [...named].slice(0, 3).join(", ") + (named.size > 3 ? ` and ${named.size - 3} more` : "");
  return `These stated rules name a file this edit touched (${where}); they had not been given to this session:\n${lines.join("\n")}`;
}

/** The post-edit result with the note added: right after the header of its
 *  context (so the cap cuts the longer notes, not this), or after a block's
 *  reason (the break comes first). `cap` is the hooks' inline cap. */
export function withScopeRules(raw, note, header, cap) {
  if (!note) return raw;
  const lead = (text) => (text.startsWith(header) ? `${header}\n${note}\n\n${text.slice(header.length).replace(/^\n+/, "")}` : `${note}\n\n${text}`);
  if (!raw) return { json: { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: cap(`${header}\n${note}`) } } };
  if (raw.block) return { ...raw, block: cap(`${raw.block}\n\n${note}`) };
  const out = raw.json?.hookSpecificOutput;
  if (typeof out?.additionalContext === "string") return { ...raw, json: { ...raw.json, hookSpecificOutput: { ...out, additionalContext: cap(lead(out.additionalContext)) } } };
  return raw;
}
