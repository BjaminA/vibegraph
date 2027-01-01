// `hook <event>` (2026-09-28) — VibeGraph inside ONE warm Claude Code session.
//
// The head-to-heads measured the same thing three times: plain Claude with
// the knowledge on disk matched the orchestrated run's quality at 2–4× the
// speed, and what the orchestration added was DELIVERY (each worker handed
// its thread's contract, rules and skill) and ENFORCEMENT (a deterministic
// check that rejects). Claude Code hooks give a single session both, with no
// extra model spawn:
//
//   session-start  an orientation (the project, entry points, every stated
//              rule in one line, the skills) and the session's BASELINE of
//              findings; after a compaction or /clear the delivery record is
//              reset — what was delivered was summarised away.
//   prompt     route the prompt to the threads that own it (the remit
//              matcher; else a KEYWORD guess, labelled) and add, once per
//              session each: contract, routed rules, ratified skill, the
//              STATED architecture (arch_context.mjs) and enabled generic
//              direction as rule headlines (direction.mjs).
//   post-edit  Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell — re-check every stated
//              rule; a NEW violation of a gating verb BLOCKS with the rule,
//              the offending call and, once, an enabled skill's why for it.
//   stop       the same check once more before the turn may end.
//
// Every context stays under Claude Code's 10,000-char inline limit
// (INLINE_CAP); what does not fit is named and sent by a later prompt. Only
// NEW findings count (the derived-gate rule): a violation the tree already
// had is not this session's doing. A blocked violation that later clears is
// recorded as a LESSON (lessons.mjs), never injected. Zero tokens, nothing
// written to the project (state under ~/.cache); a failing hook tells the
// person (`systemMessage`) and never blocks — silence would look like a pass.

import { sourceStamp } from "./source_stamp.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { cacheDirFor } from "../envelope_cache.mjs";
import { threadContexts } from "../thread_context.mjs";
import { runConstraintChecks, workingTreeDelta } from "./check.mjs";
import { remember, settlePending } from "./pending_blocks.mjs";
import { checkTimeLeft, lateBaselineNote, outOfTimeAnswer, ranOutNote } from "./hook_budget.mjs";
import { fitContract, restOfContract } from "./contract_fit.mjs";
import { buildRemitIndex, matchQuestion, applyRoutingBudget, tokenizeQuestion } from "../../src/server/thread_remit.ts";
import { buildKeywordIndex, matchKeywords } from "../../src/server/thread_keywords.ts";
import { loadConstraints } from "../../src/server/constraint_store.ts";
import { threadRuleBlock, noteRules } from "./rule_block.mjs";
import { formatContractBlock } from "../../src/server/thread_contract.ts";
import { getThreadSkill, injectableSkillText } from "../../src/server/thread_skill_store.ts";
import { affectedTests } from "../../src/shared/test_reach.ts";
import { findingsOf, OFFENDERS_PER_CHECK, renderFindings, rescopeHint, countLine, testsLine } from "./hook_findings.mjs";
import { appendHookLog, deliverySnapshot, logEntry, noteFindings, noteRouting } from "./hook_log.mjs";
import { archForPrompt } from "./arch_context.mjs";
import { promptBriefLines, gapLinesForPrompt, editBriefNote } from "./brief_context.mjs";
import { orientation, inboxNote } from "./orientation.mjs";
import { planAffectedNote, planForPrompt, planReserve, plannedThreadsForPrompt } from "./plan_context.mjs";
import { softwareForPrompt } from "./software_context.mjs";
import { directionForPrompt, directionForFindings } from "./direction.mjs";
import { fitText } from "./hook_text.mjs";
import { projectDirectionAfterEdit, projectDirectionBaseline } from "./project_direction_context.mjs";
import { untrustedBaseline, newUntrustedNote } from "../dataflow_cache.mjs";
import { projectFindings } from "../findings.mjs";
import { findingsOn, formatFindingsBlock } from "../../src/shared/findings.ts";
import { mayBeSource } from "../../src/server/languages.ts";
import { nonSourceInterest, nonSourceNotes } from "./hook_data.mjs";
import { aboutTests, entryRoles } from "../../src/shared/entry_roles.ts";
import { vocabularyRoute } from "./vocab_route.mjs";
import { rootCommands } from "./root_arg.mjs";
import { noteListedRules, scopeRulesAfterEdit, withScopeRules } from "./scope_rules_context.mjs";
import { absorbBasisChange, basisOf } from "./hook_baseline.mjs";
import { promisesAfterEdit, promisesBeforeEdit, promisesForPrompt, stopWithPromises } from "./promise_context.mjs";

export const HOOK_EVENTS = ["session-start", "prompt", "post-edit", "stop", "pre-edit"];
const MIN_PROMPT_CHARS = 12;
/** Claude Code keeps hook context inline up to 10,000 characters. */
export const INLINE_CAP = 9500; let cap = INLINE_CAP; // another host keeps less inline and says so (runHook's cap, hosts/*.mjs)
/** The share of one prompt's context a ratified skill may take. */
const SKILL_ROOM = 4500;
const HEADER = "VibeGraph (deterministic — derived from the code's IR and the operators' stated rules, not written by a model):";

// ── session state ──────────────────────────────────────────────────────

function sessionFile(absRoot, sessionId) {
  const safe = String(sessionId || "no-session").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return join(cacheDirFor(absRoot), "sessions", `${safe}.json`);
}
function readSession(path) { try { return JSON.parse(readFileSync(path, "utf-8")); } catch { return {}; } }
function writeSession(path, state) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify(state));
}
/** What the session's context holds. A compaction or /clear empties it: every "already
 *  sent" record goes (baseline / block counts are bookkeeping and stay). */
export const DELIVERY_KEYS = ["contracts", "partialContracts", "rules", "injectedSkills", "globalRulesSent", "parseNote", "oriented", "planRev", "software", "plannedThreadsSent", "arch", "direction", "gapsSent", "briefSent", "briefTouched", "planGoneSent", "findingsSent", "scopeKey", "listedRules", "listedWhole", "promisesSent"];
const resetDelivery = (state) => { for (const k of DELIVERY_KEYS) delete state[k]; };

// ── the inline cap (fitText: hook_text.mjs) ───────────────────────────
export { fitText };
const capped = (text) => fitText(text, cap, "`vibegraph-knowledge check --uncommitted` or the export has it all");

// ── findings (hook_findings.mjs; re-exported for this module's importers) ──
export { findingsOf, OFFENDERS_PER_CHECK, renderFindings, rescopeHint, testsLine };

function check(absRoot, loaded, commands = false) {
  return runConstraintChecks({ root: absRoot, loaded, uncommitted: true, commit: "working-tree", commands });
}

/** The session's baseline: what the tree already had, and the source stamp it
 *  was taken at. The stamp is "source as of the last check", and a baseline IS
 *  a check (M4 class 2: without it the session's first shell command — an
 *  `ls`, a `git status` — found no stamp and ran a full check). */
function takeBaseline(absRoot, loaded, state, constraints) {
  if (state.baseline) return;
  const now = findingsOf(check(absRoot, loaded));
  state.baseline = now.map((f) => f.key); state.basis = basisOf(constraints);
  state.lateBaseline = lateBaselineNote(state, now, new Map(constraints.map((c) => [c.id, c.text]))) ?? undefined; // hook_budget.mjs
  delete state.ranOut;
  state.sourceStamp ??= sourceStamp(absRoot);
  untrustedBaseline(loaded.envelope, absRoot, state); projectDirectionBaseline(absRoot, loaded, state);
}

/** Files the parser could not read. Said, never swallowed: a rule touching
 *  them reads unverifiable, and a hook that went quiet about it would look
 *  like a pass (the first live run had 17 of them and said nothing). */
function parseNote(loaded) {
  const errs = Object.keys(loaded.parseErrors ?? {});
  const part = Object.keys(loaded.partialParses ?? {});
  const lines = [];
  if (errs.length) {
    const shown = errs.slice(0, 8).join(", ");
    lines.push(`VibeGraph could not parse ${errs.length} file(s) (${shown}${errs.length > 8 ? ", …" : ""}), so nothing is known about them and rules touching them read unverifiable. First error: ${String(loaded.parseErrors[errs[0]]).slice(0, 200)}`);
  }
  // A PARTLY read file has an IR: it is checked, minus the construct the
  // grammar could not read. Said once, never treated as a failure.
  if (part.length) lines.push(`${part.length} file(s) were read only partly — a construct the parser could not read was dropped, the rest is checked: ${part.slice(0, 8).join(", ")}${part.length > 8 ? ", …" : ""}.`);
  return lines.length ? lines.join("\n") : null;
}

// ── session start: orientation ─────────────────────────────────────────

function onSessionStart(input, { absRoot, loaded, state, constraints }) {
  const source = String(input.source ?? "startup");
  const out = [];
  if (source === "compact" || source === "clear") {
    resetDelivery(state);
    out.push(source === "compact"
      ? "(The conversation was compacted: thread contracts and rules delivered earlier may be gone from it, so VibeGraph will send them again when a prompt names their code.)"
      : "(New conversation: VibeGraph will send thread contracts and rules again when a prompt names their code.)");
  } else if (state.oriented) {
    return null; // resumed with its context intact
  }
  takeBaseline(absRoot, loaded, state, constraints);
  const late = ranOutNote("session-start", state); if (late) out.push(late);
  untrustedBaseline(loaded.envelope, absRoot, state); projectDirectionBaseline(absRoot, loaded, state);
  out.unshift(orientation(absRoot, loaded, constraints));
  const pn = parseNote(loaded);
  if (pn) { out.push(pn); state.parseNote = pn; }
  state.oriented = true;
  return { json: { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: capped(`${HEADER}\n\n${out.join("\n\n")}`) } } };
}

// ── prompt: routed context ─────────────────────────────────────────────

function onPrompt(input, { absRoot, loaded, state, constraints, trace }) {
  const env = loaded.envelope;
  const out = [];
  let room = cap - HEADER.length - 400;
  takeBaseline(absRoot, loaded, state, constraints);
  const late = ranOutNote("prompt", state); if (late) { out.push(late); room -= late.length; }
  const pn = parseNote(loaded);
  if (pn && state.parseNote !== pn) { out.push(pn); state.parseNote = pn; room -= pn.length; }
  // The routed threads come first (2026-10-20, live run: the whole plan and five
  // software specs went in ahead of the task's own thread, which was the part
  // cut): the plan takes what is left after them, its objective line kept room
  // for, and is placed here, above them.
  const reserve = planReserve(absRoot);
  room -= reserve;
  const planAt = out.length;

  const prompt = String(input.prompt ?? "");
  const long = prompt.trim().length >= MIN_PROMPT_CHARS;
  const owed = promisesForPrompt(absRoot, prompt, state, trace, 3000); if (owed) { out.push(owed); room -= owed.length; } // what the request leaves out, first (promise_context.mjs)
  // 2026-10-30: route among the places a program starts and the library;
  // tests only when the prompt is about tests (entry_roles.ts)
  const roles = entryRoles(env.entryPoints ?? [], env.threads);
  const tests = aboutTests(prompt);
  const routable = env.threads.filter((t) => tests || roles.get(t.entryPointId) !== "test");
  const strong = long ? matchQuestion(prompt, buildRemitIndex(routable), { limit: 3 }) : [];
  // Greenfield: a planned thread the code does not have yet (plan_context.mjs).
  const planned = long ? plannedThreadsForPrompt(absRoot, env, prompt, state) : { block: null, ids: [] };
  if (planned.block) { out.push(planned.block); room -= planned.block.length; }
  // No code-shaped token: the code's own words, labelled a guess — unless the
  // prompt is about planned work, which a guess at existing code would mislead.
  let weak = [];
  if (long && !strong.length && !planned.ids.length) {
    const docOf = (file, id) => (env.files[file]?.nodes ?? []).find((n) => n.id === id)?.docstring ?? null;
    const named = tokenizeQuestion(prompt);
    const words = [...named.nodeIds, ...named.files, ...named.symbols];
    // the names a person ratified first (vocab_route.mjs), then the code's words
    const v = vocabularyRoute(absRoot, env, prompt, routable, docOf, words);
    weak = v.matches.length ? v.matches.map((m) => ({ ...m, via: v.said })) : matchKeywords(prompt, buildKeywordIndex(routable, docOf), { limit: 2, named: words });
  }
  let routedForSoftware = [];
  const matches = strong.length ? strong : weak.map((w) => ({ entryPointId: w.entryPointId, qualifiedName: w.qualifiedName, matchedOn: [], score: w.score, weakTerms: w.terms, ...(w.via ? { via: w.via } : {}) }));
  noteRouting(trace, matches, planned.ids);

  if (matches.length) {
    const ctx = threadContexts(env, absRoot, constraints, { only: new Set(matches.map((m) => m.entryPointId)) });
    const candidates = matches.map((m) => {
      const c = ctx.byEntry.get(m.entryPointId);
      const res = c ? getThreadSkill(absRoot, m.entryPointId, c.stamp) : { exists: false };
      const text = res.exists ? injectableSkillText(res) : null;
      return {
        ...m, skillBody: text, sourceHash: text !== null && res.exists ? res.sourceHash : null,
        staleRatified: res.exists && res.status === "ratified" && res.stale && text === null,
        ...(!res.exists ? { skillState: "absent" } : res.status !== "ratified" ? { skillState: "draft" } : {}),
      };
    });
    const applied = applyRoutingBudget(candidates, new Map(Object.entries(state.injectedSkills ?? {})), Math.min(SKILL_ROOM, room));
    const weakBy = new Map(matches.filter((m) => m.weakTerms).map((m) => [m.entryPointId, m.weakTerms]));
    const viaBy = new Map(matches.filter((m) => m.via?.length).map((m) => [m.entryPointId, m.via]));
    const sentContracts = new Set(state.contracts ?? []);
    const partial = { ...(state.partialContracts ?? {}) };
    const sentRules = new Set(state.rules ?? []);
    const injected = new Map(Object.entries(state.injectedSkills ?? {}));
    const deferred = [];
    const routedEps = applied.routed.map((r) => r.entryPointId);
    const archFor = archForPrompt(absRoot, env, routedEps, state, constraints);
    const dirFor = directionForPrompt(absRoot, env, routedEps, state);
    const sentBefore = [state.briefSent, state.gapsSent]; // what counts as sent only once it is
    let briefFor = [...promptBriefLines(absRoot, routedEps, state), ...gapLinesForPrompt(absRoot, env, routedEps, state)]; // the Brief's method lines and the open facts gaps for these threads, once
    // 2026-10-23: open findings FIRST (src/shared/findings.ts), for the routed
    // threads and the threads they reach: a risk is never the part cut for length
    // (not for a keyword GUESS: it costs what a guess is worth)
    const sure = routedEps.filter((ep) => !weakBy.has(ep));
    const near = new Set(sure.flatMap((ep) => [ep, ...(ctx.byEntry.get(ep)?.contract?.crossThread?.reaches ?? [])]));
    const sentFindings = new Set(state.findingsSent ?? []);
    const open = sure.length ? findingsOn(projectFindings(env, absRoot), near).filter((f) => !sentFindings.has(f.id) && (f.severity !== "info" || f.subject.threads.some((t) => sure.includes(t)))).slice(0, 8) : [];
    const findingsText = formatFindingsBlock(open);
    if (findingsText) { out.push(findingsText); room -= findingsText.length; for (const f of open) sentFindings.add(f.id); state.findingsSent = [...sentFindings]; }
    for (const r of applied.routed) {
      const c = ctx.byEntry.get(r.entryPointId);
      const terms = weakBy.get(r.entryPointId);
      const head = terms
        ? `### Possibly related: thread ${r.qualifiedName} (entry point ${r.entryPointId}) — a KEYWORD guess ${viaBy.has(r.entryPointId) ? `within ${viaBy.get(r.entryPointId).join(" and ")} (ratified), ` : ""}from the words ${terms.map((t) => `"${t}"`).join(", ")}; the prompt named no code, so check this is the right place before relying on it`
        : `### Thread ${r.qualifiedName} (entry point ${r.entryPointId}) — matched on ${r.matchedOn.join(", ")}`;
      const parts = [head];
      const rb = threadRuleBlock(c?.routed ?? [], sentRules, state); // what the text holds, and what the budget cut
      if (rb.text) parts.push(rb.text);
      const before = JSON.stringify([state.arch ?? null, state.direction ?? null]);
      parts.push(...[archFor(r.entryPointId), dirFor(r.entryPointId)].filter(Boolean));
      if (briefFor.length) parts.push(briefFor.join("\n"));
      let block = parts.join("\n");
      // Not sent: nothing about it may be remembered as sent.
      if (block.length > room) { [state.arch, state.direction] = JSON.parse(before).map((x) => x ?? undefined); deferred.push(r.qualifiedName); continue; }
      room -= block.length; briefFor = [];
      for (const id of rb.included) sentRules.add(id); noteRules(trace, rb); // a cut rule is not "sent" (rule_block.mjs)
      // A GUESS is said as one, and costs what one is worth (M4 class 1: a
      // guessed thread's contract filled the inline limit on the MCP SDK, and
      // the 2026-10-07 field report saw the same with test threads). Its rules
      // go above; its contract and skill wait for a prompt that names its
      // code, or one command — nothing about them is recorded as sent.
      if (terms) {
        const t = `\n(A guess, so its contract and skill are not sent. If this is the place: \`vibegraph-knowledge brief ${r.entryPointId}\` prints them, or name its code in a prompt.)`;
        out.push(block + t); room -= t.length;
        continue;
      }
      // the software specs follow the threads actually given — never a guess or a deferred one
      routedForSoftware.push(r.entryPointId);
      if (r.skill && r.skill.length + 40 <= room) {
        block += `\n## Ratified thread skill\n${r.skill}`;
        room -= r.skill.length + 40;
        const hash = candidates.find((x) => x.entryPointId === r.entryPointId)?.sourceHash;
        if (hash) injected.set(r.entryPointId, hash);
      } else if (r.skill) block += "\n(Its ratified skill did not fit the inline limit this turn; name this thread again to receive it.)";
      else if (r.skillOmitted === "already-in-session") block += "\n(Its ratified skill was already given earlier in this session.)";
      else if (r.skillOmitted === "stale") block += "\n(Its ratified skill is STALE — the thread changed since it was ratified — and is withheld.)";
      else if (r.skillOmitted === "over-budget") block += "\n(Its ratified skill did not fit this turn; name this thread again to receive it.)";
      else if (r.skillMissing) block += `\n(No ratified skill for this thread: ${r.skillMissing === "draft" ? "a draft awaits ratification" : "none drafted"}.)`;
      // A contract is sent whole, or shortened by SECTION (contract_fit.mjs)
      // with what was held back remembered: "partly sent", so the next
      // prompt naming this thread sends the rest instead of "already given".
      const ep = r.entryPointId;
      const held = partial[ep];
      if (c && !sentContracts.has(ep)) {
        const fitted = room > 600 ? fitContract(formatContractBlock(c.contract), room) : null;
        if (fitted) {
          block += `\n${fitted.text}`;
          room -= fitted.text.length + 1;
          sentContracts.add(ep);
          if (fitted.held.length) partial[ep] = fitted.held; else delete partial[ep];
        } else block += "\n(Its contract did not fit the inline limit this turn; name this thread again to receive it.)";
      } else if (c && held?.length) {
        const rest = restOfContract(formatContractBlock(c.contract), held, Math.max(0, room - 200));
        if (rest.text) {
          const t = `\n(The rest of this thread's contract, held back earlier for length:)\n${rest.text}`;
          block += t;
          room -= t.length;
        }
        if (rest.held.length) {
          partial[ep] = rest.held;
          block += "\n(Still more of its contract held back for length; name this thread again, or see the export.)";
        } else delete partial[ep];
        if (rest.stale) block += "\n(Its contract changed since it was first sent; `vibegraph-knowledge export` has the current one.)";
      } else if (c) block += "\n(Its contract was already given earlier in this session.)";
      out.push(block);
    }
    // the threads did not fit: their Brief and gap lines are short — alone if they fit, else not remembered as sent
    if (briefFor.length) { const t = briefFor.join("\n"); if (t.length <= room) { out.push(t); room -= t.length; } else [state.briefSent, state.gapsSent] = sentBefore; }
    if (deferred.length) out.push(`(Also matched, not sent — over the inline limit: ${deferred.join(", ")}. Name one to receive it.)`);
    trace.deferred = deferred;
    state.contracts = [...sentContracts];
    state.partialContracts = partial;
    state.rules = [...sentRules];
    state.injectedSkills = Object.fromEntries(injected);
  } else if (!state.globalRulesSent && !planned.ids.length) {
    // No match at all: the project-wide rules, once. (The no-code arm of the
    // crystal drill routed itself from the constraints file; this puts the
    // global half of it in front of the session.)
    const rb = threadRuleBlock(constraints.filter((c) => c.scope?.all), new Set(state.rules ?? []), state);
    if (rb.text) {
      out.push(`${rb.text}\n(This prompt named no code VibeGraph could route to a thread. Name a function or file to get its thread's contract and rules.)`);
      state.rules = [...new Set([...(state.rules ?? []), ...rb.included])]; noteRules(trace, rb);
    }
    state.globalRulesSent = !rb.cut.length; // the cut ones come with the next such prompt
  }
  const planBlock = planForPrompt(absRoot, state, room + reserve);
  if (planBlock) { out.splice(planAt, 0, planBlock); room += reserve - planBlock.length; }
  const softwareBlock = softwareForPrompt(absRoot, env, routedForSoftware, state, Math.max(0, room));
  if (softwareBlock) out.push(softwareBlock);
  state.stopBlocks = 0;
  if (!out.length) return null;
  return { json: { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: capped(`${HEADER}\n\n${out.join("\n\n")}`) } } };
}

// ── edits and stop: enforcement, and lessons ───────────────────────────

function newFindings(absRoot, loaded, state, textById, sessionId, commands = false, constraints = []) {
  const now = findingsOf(check(absRoot, loaded, commands));
  settlePending(absRoot, state, now, textById, sessionId);
  // 2026-11-29: an upgrade or a rule change mid-session is not an edit (hook_baseline.mjs)
  let note = absorbBasisChange(state, now, basisOf(constraints));
  if (!state.baseline) {
    // Installed mid-session: what is there now is the baseline.
    state.baseline = now.map((f) => f.key);
    note = "VibeGraph recorded the current findings as this session's baseline; only findings after this point are reported.";
    note = [note, lateBaselineNote(state, now, textById)].filter(Boolean).join("\n\n");
  }
  delete state.ranOut; // this check was made
  const base = new Set(state.baseline);
  // What the PREVIOUS check saw (the baseline, at first): a finding absent
  // from it is one THIS edit introduced. One already reported at an earlier
  // edit is not this edit's doing, so it is not repeated as a block — the
  // Stop hook still holds the turn to every finding the session introduced.
  const before = new Set(state.lastKeys ?? state.baseline);
  state.lastKeys = now.map((f) => f.key);
  const fresh = now.filter((f) => !base.has(f.key));
  return { fresh, introduced: fresh.filter((f) => !before.has(f.key)), earlier: fresh.filter((f) => before.has(f.key)), note };
}

function onPostEdit(input, { absRoot, loaded: load, state, constraints, trace, budget }) {
  // Bash: no file path to key on. Check only when some source file moved.
  // 2026-10-07 — Claude Code on Windows edits through its PowerShell tool too
  // (field report: those edits were never checked); the same, by the stamp.
  if (input.tool_name === "Bash" || input.tool_name === "PowerShell") {
    const stamp = sourceStamp(absRoot);
    if (state.sourceStamp === stamp) { trace.skipped = "no source file changed since the last check"; return null; }
    state.sourceStamp = stamp;
    return afterEdit(null, input, { absRoot, loaded: load(), state, constraints, trace, budget });
  }
  const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (typeof target !== "string") return null;
  const abs = isAbsolute(target) ? target : resolve(absRoot, target);
  const rel = relative(absRoot, abs).split("\\").join("/");
  if (rel.startsWith("..") || rel.startsWith(".vibegraph/")) return null;
  // 2026-10-30: data, config, logs, generated output: checked when a rule,
  // a command or a ratified store reads such an edit (hook_data.mjs)
  if (!mayBeSource(basename(abs), abs)) {
    if (!nonSourceInterest(absRoot, rel, constraints)) return null;
    return afterEdit(rel, input, { absRoot, loaded: load(), state, constraints, trace, budget }, true);
  }
  state.sourceStamp = sourceStamp(absRoot);
  return afterEdit(rel, input, { absRoot, loaded: load(), state, constraints, trace, budget });
}

/** After an edit: `rel` is the edited file, or null when a shell command
 *  changed an unknown set (then every changed file's parse and tests). */
function afterEdit(rel, input, { absRoot, loaded, state, constraints, trace, budget }, data = false) {
  const textById = new Map(constraints.map((c) => [c.id, c.text]));
  const notes = [];
  let files = rel ? [rel] : [];
  if (!rel) {
    try { files = workingTreeDelta(absRoot).entries.map((e) => e.file).filter((f) => mayBeSource(basename(f), join(absRoot, f))); }
    catch { files = []; }
  }
  // Only a file with NO IR blocks: a partly read one is still checked.
  const broken = data ? [] : files.filter((f) => loaded.parseErrors?.[f]);
  if (broken.length) {
    trace.skipped = `blocked: ${broken.join(", ")} does not parse`;
    return { block: `VibeGraph could not parse ${broken.join(", ")} after this edit, so no rule can be checked against it: ${String(loaded.parseErrors[broken[0]]).slice(0, 400)}` };
  }
  const partial = files.filter((f) => loaded.partialParses?.[f]);
  if (partial.length) notes.push(`${partial.join(", ")} was read only partly (${loaded.partialParses[partial[0]]}); rules are checked on the rest of it.`);
  const { introduced, earlier, note } = newFindings(absRoot, loaded, state, textById, input.session_id, false, constraints);
  if (note) notes.push(note);
  for (const n of [directionForFindings(absRoot, introduced, state), projectDirectionAfterEdit(absRoot, loaded, state)]) if (n) notes.push(n);
  const untrusted = newUntrustedNote(loaded.envelope, absRoot, state, budget); // after the stated rules; said when there was no time for it
  for (const n of [untrusted, planAffectedNote(absRoot, loaded.envelope, files, state), editBriefNote(absRoot, loaded.envelope, files, state)]) if (n) notes.push(n);
  if (data) notes.push(...nonSourceNotes(absRoot, rel, constraints));
  const gating = introduced.filter((f) => f.gates);
  // a rule that blocks shows all its failed checks in one entry, the advice-only ones marked (hook_findings.mjs)
  const blocking = new Set(gating.map((f) => f.id));
  const advisory = introduced.filter((f) => !f.gates && !blocking.has(f.id));
  noteFindings(trace, { introduced, earlier, blocked: gating });
  trace.checked = constraints.length; // 2026-10-26: the run's timeline says "none of the N rules"
  if (advisory.length) {
    notes.push(`This edit introduced (not blocking — ${advisory.some((f) => f.verdict === "violated") ? "a violation of a rule whose check is advisory until calibrated, or " : ""}a rule the IR could not settle):\n${renderFindings(advisory, textById)}`);
  }
  // Already violated before this edit (by an earlier edit this session): one
  // line, never a block here — the end of the turn re-checks them.
  if (earlier.length) notes.push(`Already violated before this edit (not repeated; the end of the turn re-checks them): ${countLine(earlier)}.`);
  if (files.length && !data) {
    const what = files.length === 1 ? files[0] : `the ${files.length} changed source files`;
    const tests = affectedTests(loaded.envelope.threads, loaded.envelope.entryPoints, files, loaded.envelope.files);
    notes.push(tests.length ? testsLine(what, tests, files) : `No discovered test reaches ${what}.`);
  }
  if (!gating.length) return { json: { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: capped(`${HEADER}\n${notes.join("\n\n")}`) } } };
  remember(state, gating);
  return {
    block: capped(`${HEADER}\nThis edit introduced a break of a stated rule. Fix it before going on — the rule and its reason come from the people who run this code:\n${renderFindings(introduced.filter((f) => blocking.has(f.id)), textById)}\n${rescopeHint(gating)}\n\n${notes.join("\n\n")}`),
  };
}

function onStop(input, { absRoot, loaded, state, constraints, trace }) {
  const textById = new Map(constraints.map((c) => [c.id, c.text]));
  // 2026-10-30: the stop hook runs the stated `command` checks (command_check.ts)
  const { fresh, introduced, earlier, note } = newFindings(absRoot, loaded, state, textById, input.session_id, true, constraints);
  const gating = fresh.filter((f) => f.gates);
  noteFindings(trace, { introduced, earlier, fresh, blocked: input.stop_hook_active || (state.stopBlocks ?? 0) >= 2 ? [] : gating });
  trace.checked = constraints.length;
  if (!gating.length) {
    const other = [
      note, fresh.length ? `VibeGraph: ${fresh.length} new advisory or unverifiable finding(s) this session — run \`vibegraph-knowledge check --uncommitted\`.` : null,
      parseNote(loaded), inboxNote(absRoot), // M11: the person's waiting decisions, each turn
    ].filter(Boolean).join("\n");
    return other ? { json: { systemMessage: capped(other) } } : null;
  }
  remember(state, gating);
  const why = directionForFindings(absRoot, gating, state);
  const body = `${renderFindings(gating, textById)}\n${rescopeHint(gating)}${why ? `\n\n${why}` : ""}`;
  // At most twice per prompt, and never when Claude is already continuing
  // because of this hook: past that it is said to the person, not looped.
  state.stopBlocks = (state.stopBlocks ?? 0) + 1;
  if (input.stop_hook_active || state.stopBlocks > 2) {
    return { json: { systemMessage: capped(`VibeGraph: the session is ending with ${gating.length} stated-rule violation(s):\n${body}`) } };
  }
  return { block: capped(`${HEADER}\nBefore finishing: the tree now violates a stated rule. Fix it, then finish.\n${body}`) };
}

/** Run one hook. Returns `{json}` to print on exit 0, `{block}` — a reason
 *  for stderr and exit 2, the form Claude Code shows to Claude on both
 *  PostToolUse and Stop — or null for silence. */
export function runHook(event, input, { absRoot, pipeline, log = false, cap: hostCap = INLINE_CAP, budget = {} }) {
  const sessionPath = sessionFile(absRoot, input.session_id);
  const state = readSession(sessionPath); cap = hostCap;
  const t0 = Date.now(), trace = {}, before = deliverySnapshot(state);
  try {
    let memo = null;
    // `budget` {deadline, now, onStage}: hook_budget.mjs; none, no limit
    const load = () => { memo ??= loadEnvelope(absRoot, null, pipeline ?? {}, { cache: true, ...budget }); checkTimeLeft(budget); return memo; };
    const constraints = existsSync(join(absRoot, ".vibegraph", "constraints.json")) ? loadConstraints(absRoot) : [];
    // post-edit loads lazily: a shell command that changed no code costs a
    // stat walk, not a parse.
    const ctx = { absRoot, state, constraints, trace, budget };
    const raw = event === "session-start" ? noteListedRules(onSessionStart(input, { ...ctx, loaded: load() }), state)
      : event === "prompt" ? onPrompt(input, { ...ctx, loaded: load() })
        : event === "post-edit" ? withScopeRules(onPostEdit(input, { ...ctx, loaded: load }), [scopeRulesAfterEdit(input, ctx), promisesAfterEdit(input, ctx)].filter(Boolean).join("\n\n") || null, HEADER, capped) // h011, promises
          : event === "stop" ? stopWithPromises(onStop(input, { ...ctx, loaded: load() }), input, ctx, HEADER, capped) : event === "pre-edit" ? promisesBeforeEdit(input, ctx, HEADER, capped) : null;
    const out = rootCommands(raw, absRoot, input.cwd); // what it prints runs from the session's shell (root_arg.mjs)
    writeSession(sessionPath, state);
    // `hook log` (hook_log.mjs): what this firing did — real firings only.
    if (log) appendHookLog(absRoot, logEntry(event, input, out, trace, { absRoot, ms: Date.now() - t0, parsed: memo !== null, before, after: deliverySnapshot(state) }));
    return out;
  } catch (e) {
    const stopped = rootCommands(outOfTimeAnswer(e, event, trace), absRoot, input.cwd);
    if (stopped) {
      // nothing of this run is remembered but that it was stopped: the next firing checks the same edit
      writeSession(sessionPath, { ...readSession(sessionPath), ranOut: event });
      if (log) appendHookLog(absRoot, logEntry(event, input, stopped, trace, { absRoot, ms: Date.now() - t0, parsed: false, before, after: before }));
      return stopped;
    }
    return { json: { systemMessage: `VibeGraph ${event} hook failed, so nothing was checked this time: ${String(e?.message ?? e).slice(0, 300)}` } };
  }
}
