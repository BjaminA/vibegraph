#!/usr/bin/env node
// vibegraph-knowledge — PLAN-M-CRYSTAL. Crystallise what VibeGraph derives
// from a codebase and what its operators stated into files a plain Claude
// reads, and verify the stated rules against the code. Zero tokens: nothing
// export/check/init/constraints/seeds writes comes from a model. Three things
// spend tokens, each saying so in its usage line and labelling what it
// stores as a model's work until a person ratifies it: `classify` (M-CMD.3),
// `architecture --propose|--modify` (M-ARCH.4) and `skills draft`.
//
//   vibegraph-knowledge export [<root>] [--task "<text>"] [--out <dir>] [--envelope <project.json>]
//   vibegraph-knowledge --version | --help
//
// Dev:  node --experimental-strip-types --no-warnings scripts/cli/main.mjs export examples/fleet-telemetry
// Built: packages/knowledge/dist/cli.mjs (scripts/cli/build.mjs)
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { COMMAND, gitHead, locate, toolLabel } from "./paths.mjs";
import { exportKnowledge } from "../export_knowledge.mjs";
import { formatCheckReport, runConstraintChecks } from "./check.mjs";
import { hookInputFromWindows, cliPath } from "./winpath.mjs";
import { applyHooks, applyInit, ALL_SKILLS, applySkills, cliInvocation, cmdHookCommand, hookCommand, windowsHookCommand, pointerFor, skillsFromList } from "./init.mjs";
import { outdatedMod, pinnedEnv, runInitMod } from "./init_mod.mjs";
import { resolvePaths } from "../cache_dir.mjs";
import { decisionSharing, sharingAdvice } from "../../src/server/stated_files.ts";
import { HOOK_EVENTS, runHook } from "./hooks.mjs";
import { doctorReport, hookRunPayload, recordFired } from "./hook_tools.mjs";
import { DEFAULT_HOST, HOSTS, hostForHook, hostFromEnv, hostPath, hostsFromFlag, hooksRunOn } from "./hosts/registry.mjs";
import { OWN_CALL_ENV } from "../../src/shared/own_call.ts";
import { hookLogText } from "./hook_log.mjs";
import { hookDeadline } from "./hook_budget.mjs";
import { runConfig, CONFIG_USAGE } from "./config.mjs";
import { hostWarnings, installMismatch, nodeTooOld } from "./host_check.mjs";
import { describeClaude } from "../../src/server/find_claude.ts";
import { LESSONS_USAGE, runLessons } from "./lessons.mjs";
import { DIRECTION_USAGE, runDirection } from "./direction.mjs";
import { SETUP_USAGE, runSetup } from "./setup.mjs";
import { DATAFLOW_USAGE, runDataflow } from "./dataflow.mjs";
import { EXPOSURE_USAGE, runExposure } from "./exposure.mjs";
import { RUNS_IN_USAGE, runRunsIn } from "./runs_in.mjs";
import { DATA_ZONES_USAGE, runDataZones } from "./data_zones.mjs";
import { BROKERS_USAGE, runBrokers } from "./brokers.mjs";
import { DATA_MAP_USAGE, runDataMap } from "./data_map.mjs";
import { FINDINGS_USAGE, runFindings } from "../findings.mjs";
import { HOST_USAGE, runHost } from "./host.mjs";
import { SERVICES_USAGE, runServices } from "./services.mjs";
import { WORK_USAGE, runWork } from "./work.mjs";
import { PLAN_USAGE, runPlan } from "./plan.mjs";
import { runPlanDraft } from "./plan_draft.mjs";
import { runPlanScope, PLAN_SCOPE_USAGE } from "./plan_scope.mjs";
import { runSources, SOURCES_USAGE } from "./sources.mjs";
import { runStores, STORES_USAGE } from "./stores.mjs";
import { runDatabases, DATABASES_USAGE } from "./databases.mjs";
import { runImportRoots, IMPORT_ROOTS_USAGE } from "./import_roots.mjs";
import { runIoEffects, IO_EFFECTS_USAGE } from "./io_effects.mjs";
import { runSchedule, SCHEDULE_USAGE } from "./schedule.mjs";
import { runObserve, OBSERVE_USAGE } from "./observe.mjs";
import { runFact, FACT_USAGE } from "./facts.mjs";
import { runConnection, CONNECTION_USAGE } from "./connections.mjs";
import { runExplain, EXPLAIN_USAGE } from "./explain.mjs";
import { paneDoor, personOnlyStep, personRefusal, wslMarkAdvice } from "./actor.mjs";
import { AUTONOMOUS_USAGE, afterLift, autonomousLift, liftRefusal, runAutonomous, stepRoot } from "./autonomous.mjs";
import { pipelineFor, pipelineHere } from "./pipeline.mjs";
import { SOFTWARE_USAGE, runSoftware } from "./software.mjs";
import { BRIEF_USAGE, runBrief } from "./brief.mjs";
import { SYSTEM_BRIEF_USAGE, runSystemBrief } from "./system_brief.mjs";
import { CLAIM_USAGE, runClaim } from "./claim.mjs";
import { PROMISE_USAGE, runPromise } from "./promise.mjs";
import { TRACE_USAGE, runTrace } from "./trace.mjs";
import { formatClassifyReport, runClassify } from "./classify.mjs";
import { runArchitecture } from "./architecture.mjs";
import { runArchitectureCandidates } from "./architecture_candidates.mjs";
import { CONSTRAINTS_USAGE, runConstraints } from "./constraints.mjs";
import { SEEDS_USAGE, runSeeds } from "./seeds.mjs";
import { DOCS_USAGE, runDocs } from "./docs.mjs";
import { TOPOLOGY_USAGE, runTopology } from "./topology.mjs";
import { SCOPE_USAGE, runScope } from "./scope.mjs";
import { INBOX_USAGE, runInbox } from "./inbox.mjs";
import { SHOW_USAGE, runShow } from "./show.mjs";
import { SKILLS_USAGE, runSkills } from "./skills.mjs";
import { VIEW_USAGE, runView } from "./view.mjs";
import { ensureViewer, stopViewer, viewerStatus, viewEnsureText } from "./view_ensure.mjs";
import { AFFECTED_USAGE, formatAffected, runAffected } from "./affected.mjs";
import { COVERAGE_USAGE, runCoverage, runLedger } from "./coverage.mjs";
import { ledgerPage } from "../../src/shared/coverage_ledger.ts";
import { formatCoverage } from "../../src/server/coverage.ts";
import { rememberRoot, takeRootFlag } from "./root_arg.mjs";
import { cmdPull } from "./pull.mjs";
import { runContextFile } from "./context_file.mjs";
import { runReadme, addMarkers } from "./readme.mjs";

const USAGE = `${COMMAND} — what VibeGraph derives from a codebase and what its operators stated, on disk for a plain Claude.

usage:
  ${COMMAND} ${VIEW_USAGE}
  ${COMMAND} export [<root>] [options]     write .vibegraph/knowledge/ under <root> (default: cwd)
      --task "<text>"      also write plan.md: the task mapped onto the threads that own it
                           (matching is lexical: name the files, symbols or node ids it touches)
      --with-ir            also write the raw forms: per-file IR, envelope, stack, crossings, quality
      --architecture       also write the system map as data (architecture.vibegraph.json: every lens,
                           the hierarchy, subsystems, thread graph) and as a picture (architecture.html);
                           architecture.md, the same map as prose, is always written
      --archify            also write architecture.archify.json (the model in Archify's schema)
      --out <dir>          write elsewhere (the directory must be empty or a previous export)
      --envelope <file>    use a committed project envelope instead of parsing <root>
  ${COMMAND} check [<root>] [options]      verify every stated constraint's checkable half against the code
      --uncommitted        the working tree's changes against HEAD are the delta (what a hook has)
      --git <range>        a commit range's file changes are the delta (the project's own git)
                           co-changes needs one of these; without a delta it reads UNVERIFIABLE
      --commands           run the stated \`command\` checks too (the stop hook does): only a rule a
                           person stated or ratified, only when a file it watches changed
      --json               the raw results instead of the report
      exit 0 every clause passed · 1 a clause is VIOLATED (offenders named as file:node)
           · 2 nothing violated but a clause is UNVERIFIABLE, which is not a pass
           · 3 NOTHING was checked (no stated rule has a checkable half) — not a pass either
  ${COMMAND} ${AFFECTED_USAGE}
  ${COMMAND} ${COVERAGE_USAGE}
  ${COMMAND} ${LESSONS_USAGE}
  ${COMMAND} ${BRIEF_USAGE}
  ${COMMAND} ${SYSTEM_BRIEF_USAGE}
  ${COMMAND} ${CLAIM_USAGE}
  ${COMMAND} ${PROMISE_USAGE}
  ${COMMAND} ${TRACE_USAGE}
  ${COMMAND} ${DIRECTION_USAGE}
  ${COMMAND} ${DATAFLOW_USAGE}
  ${COMMAND} ${EXPOSURE_USAGE}
  ${COMMAND} ${RUNS_IN_USAGE}
  ${COMMAND} ${DATA_ZONES_USAGE}
  ${COMMAND} ${BROKERS_USAGE}
  ${COMMAND} ${DATA_MAP_USAGE}
  ${COMMAND} ${FINDINGS_USAGE}
  ${COMMAND} ${HOST_USAGE}
  ${COMMAND} ${SERVICES_USAGE}
  ${COMMAND} ${WORK_USAGE}
  ${COMMAND} ${PLAN_USAGE}
  ${COMMAND} ${PLAN_SCOPE_USAGE}
                                  the plan scope, agreed before a roadmap is drafted (\`draft\` SPENDS TOKENS)
  ${COMMAND} ${SOURCES_USAGE}
                                  the project's documents, and whether drafts may quote each one (you confirm them)
  ${COMMAND} ${STORES_USAGE}
                                  the project's data stores: proposed from the code, .gitignore, schemas and CI; you agree each
  ${COMMAND} ${DATABASES_USAGE}
                                  which database each table lives in, where the code does not say: proposed from the
                                  selectors the code shows; you agree each (zero tokens)
  ${COMMAND} ${IMPORT_ROOTS_USAGE}
  ${COMMAND} ${IO_EFFECTS_USAGE}
  ${COMMAND} ${SCHEDULE_USAGE}
  ${COMMAND} ${OBSERVE_USAGE}
  ${COMMAND} ${FACT_USAGE}
  ${COMMAND} ${CONNECTION_USAGE}
  ${COMMAND} ${EXPLAIN_USAGE}
  ${COMMAND} ${SOFTWARE_USAGE}
  ${COMMAND} ${SETUP_USAGE}
  ${COMMAND} ${AUTONOMOUS_USAGE}
  ${COMMAND} init [<root>] [--print]        point Claude at the folder: one marked block in CLAUDE.md
                                               (replaced on re-run, never duplicated) and the gitignore
                                               line for .vibegraph/knowledge/. --print shows the block only.
                                               The block names \`${COMMAND}\` when it is on PATH, else this
                                               machine's paths; --no-claude-md leaves CLAUDE.md as it is.
      --readme             also add the empty vibegraph markers to the root CLAUDE.md (else AGENTS.md;
                           AGENTS.md is created when neither exists), for \`readme sync\`
      --hooks            also install four Claude Code hooks in .claude/settings.local.json (per user,
                           never committed): each session starts with an orientation (re-sent after a
                           compaction); each prompt gets its threads' contracts, rules and skills;
                           each edit and the end of each turn re-check every stated rule, and a NEW
                           violation blocks with the rule and the offending call. Zero tokens.
      --windows            with --hooks: write them as \`wsl.exe -d <distro> -e …\` commands, for a Claude Code
                           running on Windows against this WSL project (\\\\wsl.localhost\\…); they also run from
                           inside WSL. Run init from WSL with an installed CLI (not npx).
      --remove-hooks       take exactly those hooks out again
      --mod [--windows]    the VibeGraph pane for Claude Code, in .claude/skills/vibegraph-control/ (ignored by
                           git): /vibegraph-control opens it beside the chat; the decisions waiting for you
                           (only you can press Agree / Reject), the plan, the map, a thread; the viewer follows
                           the conversation. --windows when Claude Code runs on Windows and the project in WSL.
      --remove-mod         take the pane (and its guard on person-only steps) out again; a person's step
      --host <list>        which coding agents to set up: claude, codex or all (comma-separated). Without it: the one
                           running this command, and every one the project has a file of (.claude/, CLAUDE.md,
                           .codex/, AGENTS.md); Claude Code when there is none. For Codex the block goes in
                           AGENTS.md, the hooks in .codex/hooks.json and the skills in .agents/skills/ ($vibegraph)
      --skill              also install the Claude Code skills into .claude/skills/: /vibegraph (set up and
                           use this) and the task skills /vibegraph-setup, -plan, -debug, -security, -review, -rules, -cross-check (which
                           knowledge file and command to open for that task; ~100 tokens each until used);
                           with --user into ~/.claude/skills/ instead (every project on this machine, and
                           nothing else is written)
      --skills <list>      only these task skills, e.g. --skills plan,security,rules (/vibegraph always comes along)
      --remove-skill       take every one of these skills out again (--user for the machine-wide ones)
  ${COMMAND} readme sync [<root>] [--check] [--force] [--cap=<bytes>|none]
                                               write what is derived from the code and the stated rules
                                               between those markers, and one file of the same name in each
                                               folder an architecture group governs. Zero tokens; a second
                                               run changes nothing. --check writes nothing, exits 1 when
                                               stale and prints what changed; a block edited by hand is
                                               refused (exit 2) unless --force. Exit 3: no markers.
  ${COMMAND} hook install [--target posix|wsl] [--remove] [<root>]   the same hooks without the CLAUDE.md
                                               block; --target wsl = the --windows form above, the
                                               default inside WSL (it runs from Windows and from WSL)
  ${COMMAND} hook run <event> [<root>] [--file <path> | --command "<sh>"] [--prompt "<text>"] [--session <id>]
                                               fire a hook by hand: the stdin JSON is built for you, the
                                               exit codes are the hook's (0 · 2 blocked). Events: ${HOOK_EVENTS.join(", ")}
  ${COMMAND} hook log [<root>] [--session <id> | --list] [--json]
                                               what each real hook firing did: event, ms, the threads a
                                               prompt routed to and HOW (node id / file / symbol / KEYWORD
                                               guess / planned), what was sent, deferred or cut, and the
                                               findings an edit introduced (block or advisory). Default:
                                               the session that fired last. Never the prompt or a command.
  ${COMMAND} doctor [<root>]                are the hooks installed, runnable from this side, and have
                                               they fired since installed? which Claude is found? exit 0 · 1 a warning
  ${COMMAND} ${CONFIG_USAGE}
  ${COMMAND} classify [<root>] [options]   SPENDS TOKENS: ask a model what the tools
                                               no table knows are, from how the code uses them; show the answers
      --apply              store each answer as an AGENT-STATED policy in .vibegraph/constraints.json
                           (labelled "NOT human-reviewed" everywhere the role shows; a human ratifies it
                           with: constraints ratify <id>; deleting it asks again next time)
      --dry-run            show the evidence and the prompt; spawn nothing, write nothing
      --model <id>         the model to ask (default: the claude CLI's own)
      --dossier-out <f>    write the evidence + prompt as JSON · --from-dossier <f> read it back (no parse step)
      --reply <f>          use a saved model reply instead of spawning · --show-prompt print the prompt
      exit 0 done · 3 the model could not be run or its reply was not JSON
  ${COMMAND} architecture [<root>] [options]  write the system map into <root>/.vibegraph/architecture-map/:
                                               architecture.md (for an agent), architecture.vibegraph.json (every
                                               lens as data), architecture.html (for people), architecture.json
      --archify            also write architecture.archify.json (the model in Archify's schema)
      --out <dir>          write elsewhere
      --propose            SPENDS TOKENS: ask a model for deployment / trust groups, names and a primary path;
                           every item must cite a deployment-manifest line, a doc line or a node, and is stored
                           PENDING in .vibegraph/architecture.json, drawn ghosted until decided
      --modify "<text>"    SPENDS TOKENS: re-draft the pending proposal with your words (same grounding)
      --seed-plan          zero tokens: propose groups read off the plan (.vibegraph/plan.json) — one per realised
                           planned process, and trust zones between the project and the services it names;
                           PENDING like a model's draft, decided with --ratify / --reject
      --update             SPENDS TOKENS: the map moved since the groups were ratified (see --drift): ask a model to
                           EXTEND the ratified groups (they stay fixed; it may only add members, rules or groups)
      --candidates [--json] EXPERIMENTAL, zero tokens, writes nothing: a preview of candidate components, each a guess
                           at one responsibility, with the file and line of each piece of evidence; nobody has approved them.
                           It missed its accuracy bar: on test projects it was not built for it kept 45 of 49 joins
                           right, but found 45 of 70 links where the existing groups find 59. Those projects had been
                           opened before the parser was corrected; the original run scored 46 of 47 and 46 of 70
      --drift              zero tokens: what changed since the groups were ratified, and whether it is substantial
                           (exit 0 none · 1 minor · 2 substantial — a hook or CI can ask)
      --ratify | --reject  decide the pending proposal (running this is the human's decision)
      --regroup            zero tokens: re-form the groups from facts — the identity the code runs each process
                           as (and its port), then its package; labels rebuilt from the members on every
                           derive; PENDING, replaces the stated groups once ratified (needs drift, or --force)
      --force              with --propose / --seed-plan / --regroup: draft again although the groups were already ratified
      --reply <f>          use a saved model reply instead of spawning · --dry-run print the prompt, spawn nothing
      --model <id>         the model to ask (default: the claude CLI's own)
      exit 0 done · 1 nothing to decide · 3 the model could not be run or its reply was unusable

The files that shape what export writes — each has a command:
  ${COMMAND} ${CONSTRAINTS_USAGE}
  ${COMMAND} ${SEEDS_USAGE}
  ${COMMAND} ${DOCS_USAGE}
  ${COMMAND} ${TOPOLOGY_USAGE}
  ${COMMAND} ${SCOPE_USAGE}
  ${COMMAND} ${INBOX_USAGE}
  ${COMMAND} ${SHOW_USAGE}
  ${COMMAND} ${SKILLS_USAGE}
  (the root may come last in any of these; it defaults to the current directory;
   --root <dir> on any command runs it as if from <dir>, and the hooks add it to the
   commands they print when the session's shell is in another folder)

  ${COMMAND} --version
  ${COMMAND} --help

Python 3 with libcst is required for the parse step; when libcst is missing it is installed
into a directory this tool owns (VIBEGRAPH_KNOWLEDGE_HOME, else the cache below).
VG_PYTHON names the interpreter; VIBEGRAPH_PYDEPS names a directory that already holds libcst.
Everything kept outside the project (caches, the hooks' record, the Claude check) lives in one
place: the project's .vibegraph/config.json "cacheDir", else VG_CACHE_DIR, else
$XDG_CACHE_HOME/${COMMAND}, else ~/.cache/${COMMAND}. \`doctor\` prints it; installed
hooks carry whichever of these variables is set.
`;

/** One command's lines of USAGE: its own line(s) and the indented options under them. */
export function usageFor(command) {
  const lines = USAGE.split("\n");
  // the usage writes a command with an alias as `constraint(s)`: match either
  // spelling (the live run's `constraints draft --help` got the whole usage)
  const stem = command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/s$/, "");
  const head = new RegExp(`^  ${COMMAND} ${stem}(?:s|\\(s\\))?\\b`);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!head.test(lines[i])) continue;
    out.push(lines[i]);
    for (let j = i + 1; j < lines.length && !lines[j].startsWith(`  ${COMMAND} `) && lines[j].trim(); j++) out.push(lines[j]);
  }
  return out.length ? `usage:\n${out.join("\n")}\n` : USAGE;
}

function fail(msg, code = 2) {
  process.stderr.write(`${msg}\n`);
  return code;
}

/** This package's version (for a hook that must re-run it through npx). */
function packageVersion(loc) {
  try { return JSON.parse(readFileSync(join(loc.packageRoot, "package.json"), "utf-8")).version ?? null; } catch { return null; }
}

function projectRoot(positional) {
  const abs = resolve(cliPath(positional ?? "."));
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new Error(`${abs} is not a directory`);
  return abs;
}

function cmdExport(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: { task: { type: "string" }, out: { type: "string" }, envelope: { type: "string" }, "with-ir": { type: "boolean" }, architecture: { type: "boolean" }, archify: { type: "boolean" } },
      allowPositionals: true,
    });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  const loc = locate();
  let absRoot;
  try { absRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); }
  let pipeline;
  try { pipeline = pipelineFor(loc, absRoot); } catch (e) { return fail(e.message, 3); }
  const projectCommit = gitHead(absRoot);
  const r = exportKnowledge({
    root: absRoot,
    out: parsed.values.out,
    task: parsed.values.task,
    envelope: parsed.values.envelope,
    commit: projectCommit ?? "no-git",
    tool: toolLabel(loc),
    projectCommit,
    pipeline,
    withIr: parsed.values["with-ir"] === true,
    architecture: parsed.values.architecture === true,
    archify: parsed.values.archify === true,
  });
  process.stdout.write(`wrote ${r.written.length} files to ${r.outDir}: ${r.files} source files parsed${r.withIr ? " (IR included)" : ""}, ${r.threads} thread contracts, ${r.skills.copied} skill${r.skills.copied === 1 ? "" : "s"}${r.skills.withheld ? ` (${r.skills.withheld} withheld, see README)` : ""}, ${r.constraints} stated constraints${r.packets !== null ? `, plan of ${r.packets} packets` : ""}${r.unmatchedTokens?.length ? ` (code-shaped tokens no thread owns: ${r.unmatchedTokens.join(", ")})` : ""}\n`);
  if (r.taskNamesNoCode) process.stderr.write("the task names no code (no file, symbol or node id), so plan.md is empty and says so — name what the task touches, or read threads/INDEX.md\n");
  if (Object.keys(r.parseErrors).length) process.stderr.write(`parse errors (those files carry no IR): ${Object.keys(r.parseErrors).join(", ")}\n`);
  return 0;
}

function cmdCheck(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: { git: { type: "string" }, uncommitted: { type: "boolean" }, json: { type: "boolean" }, envelope: { type: "string" }, "no-cache": { type: "boolean" }, commands: { type: "boolean" } },
      allowPositionals: true,
    });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  const loc = locate();
  let absRoot;
  try { absRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); }
  let pipeline;
  try { pipeline = pipelineFor(loc, absRoot); } catch (e) { return fail(e.message, 3); }
  const r = runConstraintChecks({
    root: absRoot, envelope: parsed.values.envelope, pipeline, git: parsed.values.git,
    uncommitted: parsed.values.uncommitted === true,
    commit: gitHead(absRoot) ?? "no-git",
    cache: parsed.values["no-cache"] !== true,
    commands: parsed.values.commands === true,
  });
  // 2026-10-23: rules git does not carry are rules CI cannot check (stated_files.ts)
  r.sharing = sharingAdvice(decisionSharing(absRoot));
  process.stdout.write(parsed.values.json ? JSON.stringify(r, null, 2) + "\n" : formatCheckReport(r));
  return r.exitCode;
}

function cmdAffected(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, options: { uncommitted: { type: "boolean" }, json: { type: "boolean" }, envelope: { type: "string" }, "no-cache": { type: "boolean" } }, allowPositionals: true });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  // A leading directory is the root; everything else is a changed file.
  const pos = [...parsed.positionals];
  let absRoot;
  if (pos.length && existsSync(resolve(pos[0])) && statSync(resolve(pos[0])).isDirectory()) absRoot = resolve(pos.shift());
  else absRoot = resolve(".");
  if (!pos.length && !parsed.values.uncommitted) return fail(`name the changed files, or pass --uncommitted\n\n${USAGE}`);
  let pipeline;
  try { pipeline = pipelineFor(locate(), absRoot); } catch (e) { return fail(e.message, 3); }
  const r = runAffected({ root: absRoot, files: pos, uncommitted: parsed.values.uncommitted === true, envelope: parsed.values.envelope, pipeline, cache: parsed.values["no-cache"] !== true });
  process.stdout.write(parsed.values.json ? JSON.stringify(r, null, 2) + "\n" : formatAffected(r));
  return 0;
}

function cmdCoverage(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, options: { json: { type: "boolean" }, envelope: { type: "string" }, "no-cache": { type: "boolean" } }, allowPositionals: true });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  const pos = [...parsed.positionals];
  let absRoot = resolve(".");
  if (pos.length && existsSync(resolve(pos[0])) && statSync(resolve(pos[0])).isDirectory()) absRoot = resolve(pos.shift());
  let pipeline;
  try { pipeline = pipelineFor(locate(), absRoot); } catch (e) { return fail(e.message, 3); }
  if (!pos.length) { // RC2 — no files named: the whole ledger
    const ledger = runLedger({ root: absRoot, envelope: parsed.values.envelope, pipeline, cache: parsed.values["no-cache"] !== true });
    if (!ledger) return fail("no ledger: an envelope read from a file carries none (drop --envelope)", 2);
    process.stdout.write(parsed.values.json ? JSON.stringify(ledger, null, 2) + "\n" : ledgerPage(ledger, basename(absRoot)));
    return 0;
  }
  const rows = runCoverage({ root: absRoot, files: pos, envelope: parsed.values.envelope, pipeline, cache: parsed.values["no-cache"] !== true });
  process.stdout.write(parsed.values.json ? JSON.stringify(rows, null, 2) + "\n" : formatCoverage(rows));
  return 0;
}

/** Is this command name on this shell's PATH? */
function onPath(name) {
  return spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf-8" }).status === 0;
}

/** Can the wsl.exe hook form be written from here? An installed CLI (an npx
 *  cache path is not stable) and wsl.exe on this side's PATH (WSL interop). */
function wslFormAvailable() {
  try { windowsHookCommand("/x", "prompt", {}); } catch (e) { return { ok: false, why: e.message }; }
  const found = spawnSync("sh", ["-c", "command -v wsl.exe"], { encoding: "utf-8" });
  return found.status === 0 ? { ok: true } : { ok: false, why: "wsl.exe is not reachable from this shell (Windows interop is off)" };
}

/** Install (or remove) the four hooks; shared by `init --hooks` and
 *  `hook install`. target "wsl" writes the wsl.exe form a Windows-side
 *  Claude Code can run against this WSL project. */
function installHooks(loc, absRoot, { remove = false, windows = false, hosts = [DEFAULT_HOST] } = {}) {
  // 2026-12-19: once per host (hosts/registry.mjs). Taking them out reaches every host that has a hook file.
  const targets = remove ? HOSTS.filter((h) => h === DEFAULT_HOST || existsSync(hostPath(absRoot, h.hooks.file))) : hosts;
  for (const host of targets) {
    // the wsl.exe form is written for a host that has one; another host gets the plain form
    const wsl = windows && host.hooks.windowsForm;
    if (!remove && !hooksRunOn(host)) {
      process.stdout.write(`${host.label}: hooks NOT written. On Windows ${host.label} runs a hook through cmd.exe, which cannot run the command VibeGraph writes. Run ${host.label} and this command inside WSL.\n`);
      continue;
    }
    let h;
    try {
      // Pin the interpreter verified NOW, by absolute path (init_mod.mjs pinnedEnv: the pane pins the same)
      const env = remove ? {} : pinnedEnv(loc, absRoot);
      const version = packageVersion(loc);
      // 2026-12-21: on Windows itself, a host that runs hooks through cmd.exe gets a line cmd.exe can run
      const cmd = !wsl && process.platform === "win32" && host.hooks.windowsShell === "cmd";
      h = applyHooks({ root: absRoot, remove, host, command: (root, event) => wsl
        ? windowsHookCommand(root, event, env, process.env.WSL_DISTRO_NAME, process.argv, process.execPath, process.execArgv, host)
        : cmd ? cmdHookCommand(root, event, env, process.argv, process.execPath, process.execArgv, version, host)
        : hookCommand(root, event, env, process.argv, process.execPath, process.execArgv, version, host) });
    } catch (e) { return fail(e.message); }
    const applies = host === DEFAULT_HOST
      ? ` They apply from the next Claude Code session, or sooner when Claude Code reloads its settings (review them with /hooks; \`${COMMAND} doctor\` says when each last fired).${wsl ? "" : " A Claude Code running on Windows against this WSL folder cannot run these: use \`hook install --target wsl\`."}`
      : ` ${host.hooks.applies} (\`${COMMAND} doctor\` says when each last fired).${wsl || !process.env.WSL_DISTRO_NAME ? "" : ` A ${host.label} running on Windows against this WSL folder cannot run these: use \`hook install --target wsl --host ${host.id}\`.`}`;
    process.stdout.write(`${h.path}: hooks ${h.state}${h.state === "removed" ? "" : ` (prompt → routed contracts, rules and skills; post-edit and stop → every stated rule re-checked, a new violation blocks).${applies}`}\n`);
  }
  // 2026-10-07 (field report) — the hooks name this Node by path; an nvm
  // Node is gone after the next `nvm` upgrade, and the hooks with it
  if (!remove && /[\\/]\.nvm[\\/]versions[\\/]/.test(process.execPath)) {
    process.stdout.write(`note: the hooks run ${process.execPath}, an nvm-managed Node. After an \`nvm\` upgrade it is gone and every hook fails — re-run this command with the new Node (\`${COMMAND} doctor\` says when that has happened).\n`);
  }
  if (!remove && windows) {
    const mark = wslMarkAdvice();
    if (mark) process.stdout.write(`note: ${mark}\n`);
  }
  return 0;
}

function cmdInit(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: {
        print: { type: "boolean" }, hooks: { type: "boolean" }, windows: { type: "boolean" }, "remove-hooks": { type: "boolean" }, "no-claude-md": { type: "boolean" },
        skill: { type: "boolean" }, skills: { type: "string" }, "remove-skill": { type: "boolean" }, user: { type: "boolean" },
        mod: { type: "boolean" }, "remove-mod": { type: "boolean" }, readme: { type: "boolean" }, host: { type: "string" },
      },
    });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  const loc = locate();
  // 2026-10-26: the VibeGraph pane for Claude Code (init_mod.mjs)
  if (parsed.values.mod || parsed.values["remove-mod"]) {
    let modRoot;
    try { modRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); }
    const r = runInitMod({ loc, absRoot: modRoot, windows: parsed.values.windows === true, user: parsed.values.user === true, remove: parsed.values["remove-mod"] === true, version: packageVersion(loc) });
    (r.exitCode ? process.stderr : process.stdout).write(r.text);
    return r.exitCode;
  }
  // The Claude Code skills: into ~/.claude/skills with --user (and nothing
  // else — a user-level install touches no project), else the project's.
  // --skill installs the base skill and all six task skills; --skills
  // plan,debug chooses; --remove-skill takes every one of ours out.
  if (parsed.values.skill || parsed.values.skills || parsed.values["remove-skill"]) {
    let results;
    const user = parsed.values.user === true;
    const remove = parsed.values["remove-skill"] === true;
    let skRoot = null;
    if (!user) { try { skRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); } }
    // 2026-12-19: into each host's own skills folder; for every project (--user), the host running this, else the first
    let skHosts;
    try { skHosts = remove ? HOSTS : user && !parsed.values.host ? [hostFromEnv() ?? DEFAULT_HOST] : hostsFromFlag(parsed.values.host, skRoot); } catch (e) { return fail(e.message); }
    try {
      const names = remove ? ALL_SKILLS : skillsFromList(parsed.values.skills);
      // 2026-10-20 — each installed skill names the command that installed it (init.mjs pinSkillCli)
      const version = packageVersion(loc);
      results = skHosts.flatMap((host) => applySkills({ names, root: skRoot, loc, user, remove, host, cli: { invocation: cliInvocation(process.argv, process.execPath, process.execArgv, version), version } })
        .map((sk) => ({ ...sk, call: host.skillCall(sk.name), quiet: host !== DEFAULT_HOST && sk.state === "absent" })));
    } catch (e) { return fail(e.message); }
    for (const sk of results.filter((x) => !x.quiet)) {
      process.stdout.write(`${sk.path}: skill ${sk.state}${sk.state === "installed" || sk.state === "updated" ? ` (${sk.call}; ${user ? "every project on this machine" : "this project"})` : ""}\n`);
    }
    if (user || remove) return 0;
  }
  let absRoot;
  try { absRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); }
  // 2026-12-19: which coding agents this project is set up for (hosts/registry.mjs)
  let hosts;
  try { hosts = hostsFromFlag(parsed.values.host, absRoot); } catch (e) { return fail(e.message); }
  if (hosts.length > 1 || hosts[0] !== DEFAULT_HOST) process.stdout.write(`setting up for: ${hosts.map((h) => h.label).join(", ")}${parsed.values.host ? "" : ` (the agent running this command and the ones this project has files of; --host ${HOSTS.map((h) => h.id).join("|")}|all to choose)`}\n`);
  if (parsed.values.hooks || parsed.values["remove-hooks"]) {
    const code = installHooks(loc, absRoot, { remove: parsed.values["remove-hooks"] === true, windows: parsed.values.windows === true, hosts });
    if (code !== 0 || parsed.values["remove-hooks"]) return code;
  }
  // 2026-10-30: the block names `vibegraph` when that is on PATH, not this
  // machine's node and script paths, which nobody else in a team can use
  const initCli = onPath(COMMAND) ? null : { invocation: cliInvocation(process.argv, process.execPath, process.execArgv, packageVersion(loc)), version: packageVersion(loc) };
  const inits = hosts.map((h) => applyInit({ root: absRoot, print: parsed.values.print === true, cli: initCli, claudeMd: parsed.values["no-claude-md"] !== true, file: h.instructionsFile }));
  const r = { ...inits[0], claudeMd: inits.find((x) => x.claudeMd !== "unchanged")?.claudeMd ?? "unchanged" };
  if (r.claudeMd === "printed") { process.stdout.write(pointerFor(initCli) + "\n"); return 0; }
  // vg-readme: the marker pair `readme sync` writes between
  if (parsed.values.readme) { const m = addMarkers(absRoot); process.stdout.write(`${m.path}: vibegraph markers ${m.state} (${COMMAND} readme sync writes between them)\n`); }
  for (const x of inits) process.stdout.write(`${x.paths.claudeMd}: ${x.claudeMd} (the block between ${"<!-- vibegraph-knowledge:begin/end -->"} is replaced on re-run)\n`);
  process.stdout.write(`${r.paths.gitignore}: ${r.gitignore} (.vibegraph/knowledge/ is generated; never commit it)\n`);
  const sharing = sharingAdvice(decisionSharing(absRoot));
  if (sharing) process.stderr.write(`note: ${sharing}\n`);
  if (r.claudeMd !== "unchanged") process.stdout.write(`next: ${COMMAND} export${existsSync(join(absRoot, ".vibegraph", "knowledge")) ? " (the folder exists; re-run to refresh it)" : ""}\n`);
  // 2026-10-20 — the rest of the setup, in order (software specs, groups, the Brief, rules, the objective, hooks)
  if (r.claudeMd !== "unchanged") process.stdout.write(`then: ${COMMAND} setup — the rest of the setup in order, with the exact commands for each step (or ${hosts.map((h) => `${h.skillCall("vibegraph-setup")} in ${h.label}`).join(", ")})\n`);
  const twoInstalls = installMismatch(absRoot, packageVersion(loc));
  if (twoInstalls) process.stderr.write(`note: ${twoInstalls}\n`);
  return 0;
}

function cmdClassify(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: {
        apply: { type: "boolean" }, "dry-run": { type: "boolean" }, model: { type: "string" },
        "dossier-out": { type: "string" }, "from-dossier": { type: "string" }, reply: { type: "string" },
        "show-prompt": { type: "boolean" }, json: { type: "boolean" }, envelope: { type: "string" },
      },
      allowPositionals: true,
    });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  let absRoot;
  try { absRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); }
  let pipeline = {};
  if (!parsed.values["from-dossier"] && !parsed.values.envelope) {
    try { pipeline = pipelineFor(locate(), absRoot); } catch (e) { return fail(e.message, 3); }
  }
  const r = runClassify({
    root: absRoot, envelope: parsed.values.envelope, pipeline,
    dryRun: parsed.values["dry-run"] === true, apply: parsed.values.apply === true, model: parsed.values.model,
    fromDossier: parsed.values["from-dossier"], dossierOut: parsed.values["dossier-out"], replyFile: parsed.values.reply,
    log: (m) => process.stderr.write(`  ${m}\n`),
  });
  if (parsed.values.json) process.stdout.write(JSON.stringify({ dossiers: r.dossiers, parsed: r.parsed ?? null, applied: r.applied ?? null, messages: r.messages }, null, 2) + "\n");
  else process.stdout.write(formatClassifyReport(r, { showPrompt: parsed.values["show-prompt"] === true }));
  for (const m of r.messages) process.stderr.write(`${m}\n`);
  return r.exitCode;
}

function cmdArchitecture(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: {
        out: { type: "string" }, envelope: { type: "string" }, propose: { type: "boolean" }, ratify: { type: "boolean" },
        reject: { type: "boolean" }, reply: { type: "string" }, "dry-run": { type: "boolean" }, model: { type: "string" },
        modify: { type: "string" }, archify: { type: "boolean" }, force: { type: "boolean" }, "seed-plan": { type: "boolean" }, regroup: { type: "boolean" },
        update: { type: "boolean" }, drift: { type: "boolean" }, svg: { type: "string" }, json: { type: "boolean" }, anyway: { type: "boolean" },
        candidates: { type: "boolean" },
      },
      allowPositionals: true,
    });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  const v = parsed.values;
  if ([v.propose, v.ratify, v.reject, v.modify !== undefined, v["seed-plan"], v.regroup, v.update, v.drift, v.svg !== undefined, v.candidates].filter(Boolean).length > 1) return fail("choose one of --propose, --modify, --update, --drift, --seed-plan, --regroup, --ratify, --reject, --svg, --candidates");
  const beside = v.candidates ? Object.keys(v).filter((k) => !["candidates", "json", "envelope"].includes(k)) : [];
  if (beside.length) return fail(`--candidates prints a preview and writes nothing: it does not take --${beside.join(", --")}`);
  const loc = locate();
  let absRoot;
  try { absRoot = projectRoot(parsed.positionals[0]); } catch (e) { return fail(e.message); }
  let pipeline = {};
  if (!v.envelope) {
    try { pipeline = pipelineFor(loc, absRoot); } catch (e) { return fail(e.message, 3); }
  }
  const r = v.candidates ? runArchitectureCandidates({ root: absRoot, envelope: v.envelope, pipeline, json: v.json === true }) : runArchitecture({
    root: absRoot, out: v.out, envelope: v.envelope, pipeline, commit: gitHead(absRoot) ?? "no-git", tool: toolLabel(loc),
    action: v.svg !== undefined ? "svg" : v.propose || v.modify !== undefined ? "propose" : v.update ? "update" : v.drift ? "drift" : v["seed-plan"] ? "seed-plan" : v.regroup ? "regroup" : v.ratify ? "ratify" : v.reject ? "reject" : null,
    replyFile: v.reply, dryRun: v["dry-run"] === true, model: v.model, guidance: v.modify, archify: v.archify === true, force: v.force === true,
    svgLens: v.svg, json: v.json === true, anyway: v.anyway === true,
  });
  for (const line of r.lines) process.stdout.write(`${line}\n`);
  for (const m of r.messages) process.stderr.write(`${m}\n`);
  return r.exitCode;
}

/** `<sub> [args...] [<root>]`: the root is the LAST positional when it is a
 *  directory (an entry id or a file path inside the project is not). */
function subAndRoot(positionals) {
  const [sub, ...rest] = positionals;
  const last = rest[rest.length - 1];
  if (last && existsSync(resolve(last)) && statSync(resolve(last)).isDirectory()) return { sub, args: rest.slice(0, -1), root: resolve(last) };
  return { sub, args: rest, root: resolve(".") };
}

function report(r) {
  for (const m of r.messages) process.stderr.write(`${m}\n`);
  if (r.lines.length) process.stdout.write(r.lines.join("\n") + "\n");
  return r.exitCode;
}

function cmdConstraints(argsIn) {
  // `list --json` is a flag; `add --json '<object>'` takes a value. Read the
  // flag off before parsing, so one option name means one thing to parseArgs.
  const listJson = (argsIn[0] === "list" || argsIn[0] === "show" || argsIn[0] === "harvest" || argsIn[0] === "ledger") && argsIn.includes("--json");
  const args = listJson ? argsIn.filter((a) => a !== "--json") : argsIn;
  let parsed;
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: {
        kind: { type: "string" }, text: { type: "string" }, note: { type: "string" }, check: { type: "string" }, policy: { type: "string" },
        json: { type: "string" }, all: { type: "boolean" }, threads: { type: "string" }, files: { type: "string" }, tools: { type: "string" },
        checks: { type: "string" }, why: { type: "string" }, as: { type: "string" },
        force: { type: "boolean" }, "dry-run": { type: "boolean" },
        // harvest (2026-10-17): the threshold and the whole list; add --cite: the source line a rule was read from
        min: { type: "string" }, cite: { type: "string" }, quote: { type: "string" },
        // draft (2026-10-19): a saved model reply, the prompt shown, the model
        reply: { type: "string" }, prompt: { type: "boolean" }, model: { type: "string" },
        // restore (RC5): which of the ratified rules a re-init lost to put back
        take: { type: "string" },
        // waive (2026-10-23): the site, the person's reason, the pinning test and dependencies
        at: { type: "string" }, reason: { type: "string" }, test: { type: "string" }, dep: { type: "string" },
      },
    });
  } catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  const { sub, args: rest, root } = subAndRoot(parsed.positionals);
  const values = { ...parsed.values, ...(listJson ? { json: true } : {}), pid: rest[1] };
  const pipeline = (sub === "add" && (values.check || values.json)) || sub === "harvest" || sub === "draft" || sub === "ledger" || sub === "waive" ?(() => { try { return pipelineFor(locate(), resolve(cliPath(root ?? "."))); } catch { return {}; } })() : undefined;
  return report(runConstraints({ root, sub, id: rest[0], values, pipeline }));
}

function cmdSeeds(args) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { note: { type: "string" }, envelope: { type: "string" } } }); }
  catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  const { sub, args: rest, root } = subAndRoot(parsed.positionals);
  let pipeline = {};
  if (!parsed.values.envelope) {
    try { pipeline = pipelineFor(locate(), root); } catch (e) { return fail(e.message, 3); }
  }
  return report(runSeeds({ root, sub, spec: rest[0], values: parsed.values, envelope: parsed.values.envelope, pipeline }));
}

async function cmdSkills(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: { missing: { type: "boolean" }, "dry-run": { type: "boolean" }, "no-lessons": { type: "boolean" }, reply: { type: "string" }, model: { type: "string" }, envelope: { type: "string" } },
    });
  } catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  const { sub, args: rest, root } = subAndRoot(parsed.positionals);
  let pipeline = {};
  if (!parsed.values.envelope) {
    try { pipeline = pipelineFor(locate(), root); } catch (e) { return fail(e.message, 3); }
  }
  return report(await runSkills({ root, sub, targets: rest, values: parsed.values, envelope: parsed.values.envelope, pipeline }));
}

/** `hook <event>` — run by Claude Code (installed by `init --hooks`). Reads
 *  the hook payload on stdin. Exit 0 with JSON on stdout, or exit 2 with the
 *  reason on stderr (the form Claude Code shows to Claude).
 *  `hook install [--target posix|wsl] [<root>]` installs them;
 *  `hook run <event> [--file f | --command c | --prompt t] [<root>]` builds the
 *  payload itself and runs the same code, same exit codes — for testing a hook
 *  by hand without hand-rolling JSON. A manual run is not recorded as a fire. */
function cmdHook(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, "vg-hook": { type: "boolean" }, target: { type: "string" }, remove: { type: "boolean" },
      file: { type: "string" }, prompt: { type: "string" }, tool: { type: "string" }, command: { type: "string" }, session: { type: "string" },
      list: { type: "boolean" }, json: { type: "boolean" }, host: { type: "string" }, pin: { type: "string", multiple: true },
    } });
  } catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  // 2026-12-21: `--pin NAME=value`, what a hook line written for cmd.exe carries
  // in place of the `NAME=value node …` prefix cmd.exe cannot run (init.mjs cmdHookCommand)
  for (const pin of parsed.values.pin ?? []) {
    const eq = pin.indexOf("=");
    if (eq < 1 || !/^[A-Z][A-Z0-9_]*$/.test(pin.slice(0, eq))) return fail(`--pin takes NAME=value, got: ${pin}`);
    process.env[pin.slice(0, eq)] = pin.slice(eq + 1);
  }
  const sub = parsed.positionals[0];
  if (sub === "log") {
    let absRoot;
    try { absRoot = projectRoot(parsed.positionals[1]); } catch (e) { return fail(e.message); }
    process.stdout.write(hookLogText(absRoot, parsed.values));
    return 0;
  }
  if (sub === "install") {
    // 2026-10-30: inside WSL the wsl.exe form is the default, because it runs
    // from both sides (a Windows-side Claude Code, and a WSL one through
    // interop); the POSIX form when that form cannot be built here
    const auto = !parsed.values.target && !parsed.values.remove && process.env.WSL_DISTRO_NAME ? wslFormAvailable() : null;
    const target = parsed.values.target ?? (auto?.ok ? "wsl" : "posix");
    if (!["posix", "wsl"].includes(target)) return fail("--target must be posix (the coding agent runs where this project is) or wsl (it runs on Windows against this WSL project)");
    let absRoot;
    try { absRoot = projectRoot(parsed.positionals[1]); } catch (e) { return fail(e.message); }
    if (auto) process.stdout.write(auto.ok ? "inside WSL: writing the wsl.exe form, which a coding agent on Windows and one in WSL can both run (--target posix for the plain form)\n" : `inside WSL, but the wsl.exe form cannot be built here (${auto.why}): writing the plain form, which only a coding agent in WSL can run\n`);
    let hosts;
    try { hosts = hostsFromFlag(parsed.values.host, absRoot); } catch (e) { return fail(e.message); }
    return installHooks(locate(), absRoot, { windows: target === "wsl", remove: parsed.values.remove === true, hosts });
  }
  const manual = sub === "run";
  const event = manual ? parsed.positionals[1] : sub;
  if (!HOOK_EVENTS.includes(event)) return fail(`hook event must be one of: ${HOOK_EVENTS.join(", ")} (or: hook install | hook run <event> | hook log)`);
  // 2026-12-19: which coding agent fired it; the installed command says (hosts/registry.mjs)
  let host;
  try { host = hostForHook(parsed.values.host); } catch (e) { return fail(e.message); }
  let input = {};
  if (manual) {
    let r;
    try { r = projectRoot(parsed.values.root ?? parsed.positionals[2]); } catch (e) { return fail(e.message); }
    if (event === "post-edit" && !parsed.values.file && !parsed.values.command) return fail("hook run post-edit needs --file <path> (an Edit/Write) or --command \"<shell>\" (a Bash edit)");
    if (event === "prompt" && parsed.values.prompt === undefined) return fail("hook run prompt needs --prompt \"<text>\"");
    const file = parsed.values.file ? resolve(r, parsed.values.file) : undefined;
    input = hookRunPayload(event, { absRoot: r, file, prompt: parsed.values.prompt, tool: parsed.values.tool, command: parsed.values.command, session: parsed.values.session });
    parsed.values.root = r;
  } else {
    // A UTF-8 byte-order mark (PowerShell adds one when it pipes text) is not JSON.
    try { input = JSON.parse(readFileSync(0, "utf-8").replace(/^\uFEFF/, "") || "{}"); } catch { input = {}; }
    // A Windows-side Claude Code (init --hooks --windows) sends Windows paths,
    // and its hook command spells our own paths `//x` to get them past Git Bash.
    input = hookInputFromWindows(input);
    for (const k of ["VG_PYTHON", "VIBEGRAPH_PYDEPS"]) if (process.env[k]?.startsWith("//")) process.env[k] = process.env[k].slice(1);
    if (parsed.values.root?.startsWith("//")) parsed.values.root = parsed.values.root.slice(1);
  }
  const silent = (msg) => { process.stdout.write(JSON.stringify({ systemMessage: msg })); return 0; };
  // 2026-10-30: a session VibeGraph itself started for a one-shot draft (a rule
  // draft, a classification, a Brief) is not the person's session: its hooks
  // do nothing and are not counted as fired (src/shared/own_call.ts)
  if (!manual && process.env[OWN_CALL_ENV]) return 0;
  input = host.normalize(input); // the host's payload, as the hook logic reads it
  let absRoot;
  try { absRoot = projectRoot(parsed.values.root ?? process.env.CLAUDE_PROJECT_DIR ?? input.cwd); }
  catch (e) { return silent(`VibeGraph ${event} hook: ${e.message}`); }
  if (!manual) recordFired(absRoot, event, input.session_id, new Date(), host.entry(process.env, input), host);
  let pipeline;
  try { pipeline = pipelineFor(locate(), absRoot); } catch (e) { return silent(`VibeGraph ${event} hook could not start the parser: ${e.message}`); }
  const t0 = Date.now();
  const r = host.reply(event, runHook(event, input, { absRoot, pipeline, log: !manual, cap: host.inlineCap, budget: { deadline: hookDeadline(event, host) } }));
  // VG_HOOK_LOG: one JSON line per run (event, ms, blocked) — what a drill
  // reports as the hooks' cost. Never the payload, never the prompt.
  if (process.env.VG_HOOK_LOG) {
    try {
      appendFileSync(process.env.VG_HOOK_LOG, JSON.stringify({
        at: new Date().toISOString(), event, ms: Date.now() - t0, blocked: !!r?.block,
        file: event === "post-edit" ? input.tool_input?.file_path ?? null : undefined,
        block: r?.block ? r.block.slice(0, 600) : undefined,
      }) + "\n");
    } catch { /* a log that cannot be written must not break the hook */ }
  }
  if (r?.block) { process.stderr.write(`${r.block}\n`); return 2; }
  if (r?.json) process.stdout.write(JSON.stringify(r.json));
  // 2026-10-07 (field report) — by hand, silence read as a failure: say what
  // the hook did, on stderr so the JSON on stdout stays what Claude Code reads
  if (manual) {
    const ctx = r?.json?.hookSpecificOutput?.additionalContext ?? r?.json?.systemMessage ?? "";
    process.stderr.write(`hook run ${event}: ${!r ? "nothing to report (no source file changed since the last check, or nothing routed)"
      : /baseline/.test(ctx) ? "baseline recorded; no new findings"
      : ctx ? `delivered ${ctx.length} chars of context (above)` : "ran; no new findings"} — exit 0\n`);
  }
  return 0;
}

/** `doctor [<root>]` — are the hooks installed, runnable from here, and have
 *  they fired since they were installed? Exit 0 fine · 1 a warning. */
function cmdDoctor(args) {
  let absRoot;
  try { absRoot = projectRoot(args.find((a) => !a.startsWith("-"))); } catch (e) { return fail(e.message); }
  const r = doctorReport(absRoot);
  for (const [level, text] of r.lines) process.stdout.write(`${level === "ok" ? "ok  " : level === "info" ? "--  " : "!!  "}${text}\n`);
  // RC7 — where everything outside the project lives, and why (scripts/cache_dir.mjs)
  const paths = resolvePaths(absRoot);
  process.stdout.write(`--  paths (cache from ${paths.source}): cache ${paths.cacheRoot}; envelopes ${paths.envelopes}; server ${paths.server}; python deps ${paths.pydeps}; Claude version check ${paths.claudeVersion}\n`);
  // 2026-10-23: the decisions travel with the code only when git carries them
  const sharing = sharingAdvice(decisionSharing(absRoot));
  if (sharing) process.stdout.write(`!!  ${sharing}\n`);
  // 2026-10-26: an installed Claude Code pane older than this version (init_mod.mjs)
  const pane = outdatedMod({ root: absRoot, loc: locate() });
  if (pane) process.stdout.write(`!!  the VibeGraph pane in ${pane.path} is from another version (${pane.file} differs): re-run \`${COMMAND} init --mod\`${process.env.WSL_DISTRO_NAME ? " --windows" : ""}\n`);
  // which Claude every Claude call uses, and how it was found (find_claude.ts)
  const claude = describeClaude();
  const found = claude.startsWith("Claude: ") && !claude.includes("failed");
  process.stdout.write(`${found ? "ok  " : "!!  "}${claude.split("\n").join("\n    ")}\n`);
  return r.ok && found ? 0 : 1;
}

function cmdSystemBrief(args) {
  const sub = ["show", "ratify", "reject", "reaffirm", "sync"].includes(args[0]) ? args[0] : null;
  let parsed;
  try {
    parsed = parseArgs({ args: sub ? args.slice(1) : args, allowPositionals: true, options: {
      estimate: { type: "boolean" }, "dry-run": { type: "boolean" }, only: { type: "string" }, reply: { type: "string" },
      model: { type: "string" }, guidance: { type: "string" }, envelope: { type: "string" }, stale: { type: "boolean" }, "skip-groups": { type: "boolean" }, anyway: { type: "boolean" },
      note: { type: "string", multiple: true }, line: { type: "string", multiple: true },
    } });
  } catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  const pos = [...parsed.positionals];
  const section = (sub === "ratify" || sub === "reject") && ["spec", "groups", "scopes", "path"].includes(pos[0]) ? pos.shift()
    : sub === "sync" && ["on", "off"].includes(pos[0]) ? pos.shift() : undefined;
  let absRoot;
  try { absRoot = projectRoot(pos[0]); } catch (e) { return fail(e.message); }
  let pipeline;
  if (!sub || sub === "show" || sub === "reaffirm") { try { pipeline = pipelineFor(locate(), absRoot); } catch (e) { return fail(e.message, 3); } }
  return report(runSystemBrief({ root: absRoot, sub, section, values: parsed.values, pipeline }));
}

function cmdBrief(args) {
  // 2026-10-08 — `brief codebase …` is the Brief (system_brief.mjs); `brief <entry id>` the thread brief
  if (args[0] === "codebase") return cmdSystemBrief(args.slice(1));
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { max: { type: "string" }, contract: { type: "boolean" } } }); }
  catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  const [entryPointId, rootArg] = parsed.positionals;
  if (!entryPointId) return fail(`brief needs an entry id (see \`skills list\` or the export's threads/INDEX.md)\n\n${USAGE}`);
  const maxChars = parsed.values.max ? Number(parsed.values.max) : undefined;
  if (maxChars !== undefined && !(maxChars >= 2000)) return fail("--max must be a number of characters, at least 2000");
  let absRoot;
  try { absRoot = projectRoot(rootArg); } catch (e) { return fail(e.message); }
  let pipeline;
  try { pipeline = pipelineFor(locate(), absRoot); } catch (e) { return fail(e.message, 3); }
  const r = runBrief({ root: absRoot, entryPointId, maxChars, pipeline, contractOnly: parsed.values.contract === true });
  process.stdout.write(r.text);
  return r.exitCode;
}

function cmdLessons(args) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" } } }); }
  catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  const sub = parsed.positionals[0];
  if (sub !== "list") return fail(`lessons: the one subcommand is \`list\`\n\n${USAGE}`);
  let absRoot;
  try { absRoot = projectRoot(parsed.positionals[1]); } catch (e) { return fail(e.message); }
  const r = runLessons({ root: absRoot, json: parsed.values.json === true });
  process.stdout.write(r.text);
  return r.exitCode;
}

function cmdView(args) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { port: { type: "string" }, open: { type: "boolean" }, ensure: { type: "boolean" }, stop: { type: "boolean" }, status: { type: "boolean" }, json: { type: "boolean" } } }); }
  catch (e) { return fail(`${e.message}\n\n${USAGE}`); }
  if (parsed.values.port && !/^\d{2,5}$/.test(parsed.values.port)) return fail("--port must be a number");
  // 2026-10-26: the viewer already serving this project, or one in the background (view_ensure.mjs)
  // 2026-12-04 (plan feedback 14): --status says whether one is running, and since when
  if (parsed.values.ensure || parsed.values.stop || parsed.values.status) {
    const what = parsed.values.stop ? "stop" : parsed.values.status ? "status" : "ensure";
    const run = what === "stop" ? stopViewer({ target: parsed.positionals[0] })
      : what === "status" ? viewerStatus({ target: parsed.positionals[0], port: parsed.values.port })
      : ensureViewer({ loc: locate(), target: parsed.positionals[0], port: parsed.values.port });
    return run.then((r) => { process.stdout.write(`${viewEnsureText(r, parsed.values.json, what)}\n`); return r.exitCode; });
  }
  return runView({ loc: locate(), target: parsed.positionals[0], port: parsed.values.port, open: parsed.values.open === true });
}

export function main(argv) {
  // Every Python child speaks UTF-8, whatever the locale (Windows: cp1252).
  process.env.PYTHONUTF8 ??= "1";
  let [command, ...rest] = argv;
  // 2026-10-20 (live run, session 3): given the pinned command in a skill,
  // the model ran `<cli> vibegraph-knowledge setup`. The tool's own name is
  // never a command, so as the first argument it is dropped — and every check
  // below, the person's-step refusal included, sees the real command.
  if (command === "vibegraph" || command === "vibegraph-knowledge" || command === "vgk") [command, ...rest] = rest;
  if (!command || command === "--help" || command === "-h" || command === "help") { process.stdout.write(USAGE); return 0; }
  if (command === "--version" || command === "-v" || command === "version") { process.stdout.write(`${toolLabel(locate())}\n`); return 0; }
  // 2026-11-04: `--root <dir>` runs any command as if from <dir> (root_arg.mjs);
  // `hook` keeps its own (a Windows-side `//path`, cmdHook)
  if (command !== "hook") {
    const r = takeRootFlag(rest);
    if (r.error) return fail(r.error);
    if (r.dir) { rest = r.rest; rememberRoot(r.dir); process.chdir(r.dir); }
  }
  // 2026-10-20 (the live setup run: `software add --help` answered "Unknown
  // option '--help'") — `--help` / `-h` after a command is that command's
  // usage; a command with a fuller help of its own is handed `help`
  if (rest.includes("--help") || rest.includes("-h")) {
    if (command === "software" || command === "plan") rest = ["help"];
    else { process.stdout.write(usageFor(command)); return 0; }
  }
  // 2026-09-30 — the steps that are a person's, refused when Claude Code runs them (actor.mjs).
  // 2026-10-07 — an old Node, or the Windows install run from WSL (host_check.mjs)
  const old = nodeTooOld();
  if (old) return fail(old, 3);
  // what the stores stamp into .vibegraph/writer.json (writer_stamp.ts)
  process.env.VG_VERSION ??= packageVersion(locate()) ?? undefined;
  if (!process.env.VG_VERSION) delete process.env.VG_VERSION;
  for (const w of hostWarnings()) process.stderr.write(`note: ${w}\n`);
  // 2026-10-07 — and when no terminal is attached (an agent's tool call,
  // either side of the Windows → WSL hop, whatever its environment says)
  const personsStep = personOnlyStep(command, rest);
  // the pane door (actor.mjs) is for an inbox decision alone
  const refusal = personsStep ? personRefusal(process.env, undefined, { pane: command === "inbox" ? paneDoor(process.env, rest) : null }) : null;
  // 2026-11-11: the project's autonomous mode lets the agent take the step,
  // stamped and logged as the agent's (autonomous.mjs); with it off, refused as before
  // 2026-11-13: only for a session started after the mode was turned on, read
  // from the process tree, not the command's environment (session_origin.mjs)
  // 2026-12-08: read at the project the step acts on, not the command's folder
  const liftAt = refusal ? stepRoot(rest) : null;
  const lifted = refusal ? autonomousLift(personsStep, liftAt) : false;
  const why = refusal && !lifted ? liftRefusal(personsStep, liftAt) : null;
  if (refusal && !lifted) return fail(`refused: \`${personsStep}\` — ${refusal}.${why ? ` Autonomous mode did not lift it: ${why}.` : ""}`, 1);
  if (lifted) return afterLift(dispatch(command, rest), personsStep, liftAt, [command, ...rest]);
  return dispatch(command, rest);
}

function dispatch(command, rest) {
  if (command === "autonomous") { const r = runAutonomous(rest); (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; }
  if (command === "view") return cmdView(rest);
  if (command === "export") return cmdExport(rest);
  if (command === "check") return cmdCheck(rest);
  if (command === "init") return cmdInit(rest);
  if (command === "classify") return cmdClassify(rest);
  if (command === "architecture") return cmdArchitecture(rest);
  if (command === "constraints" || command === "constraint") return cmdConstraints(rest);
  if (command === "seeds" || command === "seed") return cmdSeeds(rest);
  if (command === "inbox") return runInbox(rest).then((r) => { (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; });
  if (command === "show") return runShow(rest, { loc: locate() }).then((r) => { (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; });
  if (command === "scope") { const r = runScope(rest); (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; }
  if (command === "claim" || command === "claims") { const r = runClaim(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "promise") { const r = runPromise(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "trace") { const r = runTrace(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "topology") { const r = runTopology(rest); (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; }
  if (command === "docs") { const r = runDocs(rest); (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; }
  if (command === "skills") return cmdSkills(rest);
  if (command === "affected") return cmdAffected(rest);
  if (command === "coverage") return cmdCoverage(rest);
  if (command === "hook") return cmdHook(rest);
  if (command === "pull") return cmdPull(rest); // the bench tools arm (pull.mjs)
  if (command === "readme") { const r = runReadme(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; } // vg-readme
  if (command === "context-file") { const r = runContextFile(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; } // h029
  if (command === "doctor") return cmdDoctor(rest);
  if (command === "config") { const r = runConfig(rest); (r.exitCode === 2 ? process.stderr : process.stdout).write(r.text); return r.exitCode; }
  if (command === "lessons") return cmdLessons(rest);
  if (command === "brief") return cmdBrief(rest);
  if (command === "services") { const r = runServices(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "dataflow") { const r = runDataflow(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "exposure") { const r = runExposure(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "runs-in") { const r = runRunsIn(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "data-zones") { const r = runDataZones(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "brokers") { const r = runBrokers(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "data-map") { const r = runDataMap(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "findings") { const r = runFindings(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "host") { const r = runHost(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "plan" && rest[0] === "draft") return runPlanDraft(rest.slice(1)).then((r) => { (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; });
  if (command === "plan" && rest[0] === "scope") { const r = runPlanScope(rest.slice(1)); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "stores") { const at = projectRoot(rest.includes("--root") ? rest[rest.indexOf("--root") + 1] : undefined); const r = runStores(rest, { pipeline: pipelineFor(locate(), at) }); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "databases") { const r = runDatabases(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "import-roots") { const r = runImportRoots(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "io-effects") { const r = runIoEffects(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "schedule") { const r = runSchedule(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "observe") { const r = runObserve(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "fact") { const r = runFact(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "connection") { const r = runConnection(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "explain") { const r = runExplain(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "sources") { const r = runSources(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "work") { const r = runWork(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "plan") { const r = runPlan(rest); (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "direction") { const r = runDirection(rest); process.stdout.write(r.text); return r.exitCode; }
  if (command === "setup") { const r = runSetup(rest, { cli: cliInvocation(process.argv, process.execPath, process.execArgv, packageVersion(locate())).join(" ") });(r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; }
  if (command === "software") return runSoftware(rest).then((r) => { (r.exitCode === 0 ? process.stdout : process.stderr).write(r.text); return r.exitCode; });
  return fail(`unknown command: ${command}\n\n${USAGE}`);
}

const code = main(process.argv.slice(2));
if (code && typeof code.then === "function") code.then((c) => { process.exitCode = c; });
else process.exitCode = code;
