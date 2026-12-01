// Running a `command` check (2026-10-30, integrity_checks.ts declares it).
// The exit status is the verdict: a project's own validator (a JSON Schema
// run, a type check, a migrations check) is the honest answer to a data-shape
// rule, and reimplementing validators here would only drift from it.
//
// Run only where asked (the stop hook, `check --commands`), in the project
// folder, through the platform's shell, with a time limit; only for a rule a
// person stated or ratified (an agent-stated command is never run: a model
// does not get to choose what VibeGraph executes); and only when a file it
// watches (`when`) changed, when the caller knows what changed.

import { spawnSync } from "node:child_process";
import { rulesMayBlock } from "./constraint_store.ts";
import { pathAllowed, describeAllowList } from "../shared/path_match.ts";
import type { CommandCheck } from "./integrity_checks.ts";
import { passed, violated, type RuleResult } from "./check_result.ts";
import { inSessionAutonomous, whoDecidesText } from "./autonomy.ts";

type Result = RuleResult; // the contract: check_result.ts

const DEFAULT_TIMEOUT_S = 120;
const TAIL_LINES = 6;

export function runCommandCheck(root: string, check: CommandCheck, rule: { source: string; ratified?: { by?: string } }, changed: readonly string[] | null): Result {
  if (!rulesMayBlock(rule)) {
    return { verdict: "unverifiable", reason: `not run: the rule is agent-stated, and a command is run only once ${whoDecidesText(inSessionAutonomous(root), "a person ratifies it", "it is ratified (yours in autonomous mode)")} (\`constraints ratify\`). NOT treated as satisfied.`, offenders: [] };
  }
  if (check.when?.length && changed) {
    // 2026-11-04 (the verdict audit): a command not run checked nothing, so it is not a pass
    if (!changed.some((f) => pathAllowed(f, check.when!))) return { verdict: "unverifiable", reason: `not run: no file it watches (${describeAllowList(check.when)}) changed, so the state it checks was not checked. NOT treated as satisfied.`, offenders: [] };
  }
  const timeout = (check.timeout ?? DEFAULT_TIMEOUT_S) * 1000;
  const r = spawnSync(check.run, { cwd: root, shell: true, encoding: "utf-8", timeout, maxBuffer: 8 * 1024 * 1024 });
  if (r.error) {
    const why = (r.error as NodeJS.ErrnoException).code === "ETIMEDOUT" ? `it ran past ${timeout / 1000} s` : r.error.message;
    return { verdict: "unverifiable", reason: `\`${check.run}\` could not be run to the end: ${why}. NOT treated as satisfied.`, offenders: [] };
  }
  if (r.status === 0) return passed(`\`${check.run}\` exited 0`, ["what the command checks: VibeGraph reads only its exit status"]);
  const tail = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-TAIL_LINES).join(" | ").slice(0, 400);
  // 2026-11-05: 126 and 127 are the shell saying it could not run the command (not
  // executable, not found): the validator never ran, so nothing was checked. Read as
  // violated, a machine without the project's tools blocked every session at stop.
  if (r.status === 126 || r.status === 127) {
    return { verdict: "unverifiable", reason: `\`${check.run}\` could not be run here (exit ${r.status}: the command or a tool it names is not installed or not executable)${tail ? `: ${tail}` : ""}. NOT treated as satisfied.`, offenders: [] };
  }
  return violated(`\`${check.run}\` exited ${r.status ?? `on signal ${r.signal}`}${tail ? `: ${tail}` : ""}`, [`command: ${check.run}`], "the command's exit status");
}
