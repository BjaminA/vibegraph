// Headless, read-only advice for an external coordinator. No agent spawn,
// project writes, approvals, test execution or command-rule execution.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadEnvelope } from "../quality_check.mjs";
import { threadContexts } from "../thread_context.mjs";
import { taskPlan } from "../task_plan.mjs";
import { deriveStackProfile } from "../../src/server/quality/profile.ts";
import { deriveQualityModel } from "../../src/server/quality/model.ts";
import { droppedConstraints, loadConstraints, rulesMayBlock, statedRules } from "../../src/server/constraint_store.ts";
import { summarizeContract } from "../../src/server/thread_contract.ts";
import { getThreadSkill } from "../../src/server/thread_skill_store.ts";
import { requestWithPromises } from "../../src/server/promise_ticket.ts";
import { pipelineHere } from "./pipeline.mjs";
import { fields, requireInput, roadmap, schedule } from "./work_schedule.mjs";
import { checkout, verify } from "./work_verify.mjs";

export const WORK_USAGE = `work analyse --task <json-file>    derive task packets, rule IDs and verification criteria
      work schedule --input <json-file>    recommend workers by dependency and file scope
      work roadmap --input <json-file>     list dependency-ready stages of a BuildPlan
      work verify --packet <json-file> [--baseline <analysis-file>]    inspect Git scope, rules and affected tests
      work capabilities                    probe the protocol without loading a project
      JSON v1, advisory only. Use - for stdin. No agents, checks that run commands, or tests are launched.`;

const flags = { analyse: "task", schedule: "input", roadmap: "input", verify: "packet" };
function read(file) {
  const data = readFileSync(file === "-" ? 0 : file, "utf8");
  let obj;
  try { obj = JSON.parse(data); } catch { throw new Error("invalid JSON input"); }
  requireInput(obj?.version === "1", "expected version string 1");
  return obj;
}

function analyse(input, loaded, revision) {
  const { absRoot, envelope: env, parseErrors, partialParses, ledger } = loaded;
  const { task, anchors = [], maxPackets = 8 } = input;
  const constraints = loadConstraints(absRoot);
  const { byEntry, stack } = threadContexts(env, absRoot, constraints);
  const threads = [];
  for (const [entryPointId, { contract, stamp, routed, thread }] of byEntry) {
    if (!thread.slim) threads.push({ entryPointId, summary: summarizeContract(contract), routed,
      skill: getThreadSkill(absRoot, entryPointId, stamp) });
  }
  const commit = revision?.head ?? "no-git";
  const { profile } = deriveStackProfile(env, stack, { project: absRoot, commit });
  const { model } = deriveQualityModel(profile, constraints, { commit });
  const query = [task, ...anchors.map((s) => "`" + s + "`")].join(" ");
  const plan = taskPlan({ task: query, maxPackets, threads, env, absRoot, constraints, stack, profile, model, commit });
  const keys = new Map(plan.packets.map((p) => [p.entryPointId, p.id]));
  const packets = plan.packets.map((p) => ({
    ...p, needs: p.boundaries.dependsOn.map((ep) => keys.get(ep)),
  }));
  const rules = statedRules(constraints).map((c) => ({
    id: c.id, source: c.source, text: c.text, scope: c.scope, mayBlock: rulesMayBlock(c),
  }));
  return { revision, task, anchors, packets, atLimit: packets.length === maxPackets,
    cycles: plan.cycles, unmatchedTokens: plan.unmatchedTokens, empty: plan.empty ?? null,
    rules, dropped: droppedConstraints(absRoot), promises: requestWithPromises(absRoot, task).added,
    coverage: { parseErrors, partialParses, ledger } };
}

function validateTask(input) {
  fields(input, ["version", "task", "anchors", "maxPackets"]);
  const { task, anchors = [], maxPackets = 8 } = input;
  requireInput(typeof task === "string" && task.trim() && task.length <= 20000, "expected a task of 1..20000 characters");
  requireInput(Array.isArray(anchors) && anchors.length <= 128 &&
    anchors.every((s) => typeof s === "string" && s.trim() && s.length <= 512 && !/[`\r\n]/.test(s)), "invalid anchors");
  requireInput(Number.isInteger(maxPackets) && maxPackets >= 1 && maxPackets <= 16, "maxPackets must be 1..16");
}

function execute(action, args) {
  if (action === "capabilities" && !args.length) return { actions: Object.keys(flags) };
  requireInput(Object.hasOwn(flags, action), "expected analyse, schedule, roadmap, verify or capabilities");
  const key = flags[action];
  const options = { [key]: { type: "string", multiple: true } };
  if (action === "verify") options.baseline = { type: "string", multiple: true };
  const { values } = parseArgs({ args, options });
  requireInput(values[key]?.length === 1 && Object.values(values).every((v) => v.length === 1),
    "expected exactly one --" + key + " and no repeated flags");
  const source = values[key][0], baseline = values.baseline?.[0];
  requireInput(source !== "-" || baseline !== "-", "stdin may only be read once");
  const input = read(source);
  if (action === "schedule") return schedule(input);
  if (action === "roadmap") return roadmap(input);
  const root = process.cwd();
  const load = () => loadEnvelope(root, null, pipelineHere(root), { cache: true });
  if (action === "verify") return verify(input, baseline === undefined ? null : read(baseline), load);
  validateTask(input);
  const revision = checkout(false);
  const report = analyse(input, load(), revision);
  requireInput(JSON.stringify(checkout(false)) === JSON.stringify(revision), "checkout changed during analysis");
  return report;
}

export function runWork([action, ...args]) {
  try {
    const result = execute(action, args);
    return { exitCode: 0, text: JSON.stringify({ version: "1", action, advisory: true, ...result }) + "\n" };
  } catch (e) {
    return { exitCode: 2, text: JSON.stringify({ version: "1", action, error: e.message }) + "\n" };
  }
}
