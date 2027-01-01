// M-CRYSTAL.3 — `check`: every stated constraint's checkable half, verified
// against the tree from the command line. A verifier, not a gate: the
// server decides who may REJECT from calibration standings; this reports
// everything and lets the person, or the hook that ran it, decide.
//
// THREE verdicts, never two (M-GRAMMAR). `unverifiable` is not a pass: an
// unknown target, a missing guard, a dynamic call that could BE the target
// all say so, with the reason. A checker that silently passes what it
// could not check is worse than the prose it replaces, because it looks
// like proof. Exit 0 = every clause passed; 1 = something is violated;
// 2 = nothing violated but something could not be verified.
//
// The same functions the server's pre-checks call, over the same facts
// builder (src/server/quality/facts.ts builds the grammar's four fields
// exactly as the server does): the three M-GRAMMAR verbs run once over the
// whole project; a Run 1 verb runs per thread the constraint routes to,
// which is the unit those verbs are written against (a loop is a thread's
// loop), and the verdicts are joined — violated on any thread is violated.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { loadEnvelope, gitDelta } from "../quality_check.mjs";
import { projectPrefix, toProject } from "../git_paths.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { droppedConstraints, loadConstraints, rulesMayBlock, statedRules } from "../../src/server/constraint_store.ts";
import { checkStatedRules } from "../../src/server/constraint_report.ts";
import { historicalAdvice, historicalFolders, inHistorical } from "../../src/server/historical_copies.ts";

/** The working tree's changes against HEAD as a run delta — what a hook
 *  after an edit has (nothing is committed yet), and what `co-changes`
 *  needs. `git status --porcelain` with untracked files listed one by one. */
export function workingTreeDelta(cwd) {
  const out = execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] });
  const entries = [];
  for (const line of out.split("\n")) {
    if (line.trim() === "") continue;
    const xy = line.slice(0, 2);
    let file = line.slice(3);
    if (file.includes(" -> ")) file = file.split(" -> ").pop();
    if (file.startsWith('"') && file.endsWith('"')) file = file.slice(1, -1);
    const change = xy === "??" || xy.includes("A") ? "added" : xy.includes("D") ? "removed" : "changed";
    entries.push({ packetId: "working-tree", file, nodeId: null, change });
  }
  // porcelain paths are the repository's; a project in a folder of it keys
  // its files from that folder (git_paths.mjs)
  const { entries: kept, outside } = toProject(entries, projectPrefix(cwd));
  return { entries: kept, complete: true, outside };
}

/**
 * @returns {{ root, commit, constraints, unchecked: string[], results: Array, summary, exitCode, parseErrors }}
 *   `results` has one row per (constraint, clause): id / rule / described /
 *   verdict / reason / offenders (`file:node`) / notFollowed / threads.
 */
export function runConstraintChecks({ root, envelope: envelopePath, pipeline, git, uncommitted, commit, cache = false, loaded = null, commands = false, delta = null }) {
  // `loaded` — an envelope the caller already has (the hooks reuse one per run).
  const { absRoot, envelope: env, parseErrors } = loaded ?? loadEnvelope(root, envelopePath, pipeline ?? {}, { cache });
  const constraints = existsSync(join(absRoot, ".vibegraph", "constraints.json")) ? loadConstraints(absRoot) : [];
  let runDelta = delta;
  let deltaNote = null;
  if (uncommitted) {
    try { runDelta = workingTreeDelta(absRoot); deltaNote = `delta: the working tree's ${runDelta.entries.length} uncommitted change(s) against HEAD`; }
    catch { deltaNote = "delta: --uncommitted asked for the working tree's changes, but this is not a git repository, so co-changes cannot be verified"; }
  } else if (git) {
    runDelta = gitDelta(git, absRoot);
    deltaNote = `delta: ${runDelta.entries.length} file change(s) in ${git}`;
  }
  // The rule loop is src/server/constraint_report.ts: the GUI's Rules panel
  // calls the same function, so a verdict on screen is the one printed here.
  // 2026-10-30: `command` checks run only when asked, against what changed (command_check.ts)
  const ran = commands ? { changed: runDelta ? runDelta.entries.map((e) => e.file) : null } : undefined;
  const report = checkStatedRules({ envelope: env, root: absRoot, constraints, commit, runDelta, stack: buildStackIndex(env, absRoot), commands: ran, parseErrors });
  const { results, unchecked, summary } = report;
  // 2026-10-17 — 3 when NOTHING was checked: "nothing to check" and
  // "everything checks out" must not read the same (a field run's `check`
  // could not fail, and its exit 0 read as a pass)
  // 2026-10-30: an agent-stated rule no person has ratified is reported as
  // advice and never sets the exit code (rulesMayBlock)
  const reviewed = results.filter((x) => rulesMayBlock(x));
  const advisory = results.filter((x) => !rulesMayBlock(x) && x.verdict !== "pass").length;
  const exitCode = reviewed.some((x) => x.verdict === "violated") ? 1 : reviewed.some((x) => x.verdict === "unverifiable") ? 2 : summary.checked === 0 ? 3 : 0;
  // 2026-10-07 — folders of old copies (historical_copies.ts): said, and their offenders marked
  const historical = historicalFolders(Object.keys(env.files ?? {}));
  const rules = statedRules(constraints).length;
  // RC5 — an entry this version could not read is never checked: said, not skipped in silence
  const dropped = droppedConstraints(absRoot);
  return { root: absRoot, commit, constraints: rules, classifications: constraints.length - rules, unchecked, results, summary, advisory, exitCode, parseErrors, deltaNote, historical, dropped };
}

const NOT_A_GATE = "NOTHING WAS CHECKED — this is not a pass, and `check` is not a gate here until a stated rule has a checkable half (`constraints add --check …`)";

export function formatCheckReport(r) {
  // 2026-11-03 (M-BINDINGS, a field review: the note sat under every verdict
  // and read as an afterthought): rules git does not carry are said first
  const lines = r.sharing ? [`!! ${r.sharing}`, ""] : [];
  if (!r.constraints) {
    lines.push(`no stated rules in .vibegraph/constraints.json${r.classifications ? ` (${r.classifications} tool classification${r.classifications === 1 ? "" : "s"}, which are not rules)` : ""} — a rule states what the code cannot reveal; its checkable half is what this verifies`);
    lines.push(`${NOT_A_GATE} → exit ${r.exitCode}`);
    return lines.join("\n") + "\n";
  }
  for (const row of r.results) {
    lines.push(`[${row.id}] ${row.rule} — ${row.described} → ${row.verdict === "pass" ? "pass" : row.verdict.toUpperCase()}${!rulesMayBlock(row) && row.verdict !== "pass" ? " (agent-stated, not yet ratified: advice)" : ""}`);
    for (const o of row.offenders) lines.push(`     offender: ${o}${inHistorical(String(o).split(":")[0], r.historical ?? []) ? " (historical copy — in a folder of old copies)" : ""}`);
    lines.push(`     ${row.reason}`);
    if (row.verdict === "pass" && row.notFollowed.length) lines.push(`     not followed: ${row.notFollowed.join("; ")}`);
    if (row.verdict === "unverifiable") lines.push("     (unverifiable is NOT a pass: the code did not let the checker decide)");
  }
  if (r.deltaNote) lines.push(r.deltaNote);
  if (r.unchecked.length) lines.push(`${r.unchecked.length} constraint${r.unchecked.length === 1 ? " has" : "s have"} no checkable half (prose only, a reader's job): ${r.unchecked.join(", ")}`);
  if (Object.keys(r.parseErrors ?? {}).length) lines.push(`parse errors — those files carry no IR and were not checked: ${Object.keys(r.parseErrors).join(", ")}`);
  if (r.dropped?.length) lines.push(`constraints.json holds ${r.dropped.length} entr${r.dropped.length === 1 ? "y" : "ies"} this version could not read, so not checked: ${r.dropped.map((d) => `${d.id ?? "(no id)"} (${d.reason})`).join("; ")}`);
  const advice = historicalAdvice(r.historical ?? []);
  if (advice) lines.push(`note: ${advice}`);
  if (!r.summary.checked) lines.push(NOT_A_GATE);
  if (r.advisory) lines.push(`${r.advisory} of these come from agent-stated rules no person has ratified: reported, not counted in the exit code (\`constraints ratify <id>\` makes one count)`);
  lines.push(`${r.summary.checked} checked: ${r.summary.violated} violated, ${r.summary.unverifiable} unverifiable, ${r.summary.pass} pass → exit ${r.exitCode}`);
  return lines.join("\n") + "\n";
}
