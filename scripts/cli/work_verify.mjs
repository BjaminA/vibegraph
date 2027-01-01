// Compare a trusted assignment to the checkout on disk. No worker-reported
// change lists, ref expressions, shell commands or automatic approvals.
import { execFileSync } from "node:child_process";
import { boundaryCounts } from "../../src/server/plan_work.ts";
import { summarizeContract } from "../../src/server/thread_contract.ts";
import { threadContexts } from "../thread_context.mjs";
import { loadConstraints } from "../../src/server/constraint_store.ts";
import { runConstraintChecks } from "./check.mjs";
import { runAffected } from "./affected.mjs";
import { fileList, fields, identifier, requireInput } from "./work_schedule.mjs";

function git(...args) {
  const data = execFileSync("git", ["--no-optional-locks", ...args],
    { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024 });
  return new TextDecoder("utf-8", { fatal: true }).decode(data);
}

export function checkout(required) {
  try {
    const head = git("rev-parse", "--verify", "HEAD").trim();
    const dirty = Boolean(git("status", "--porcelain=v1", "-z", "--untracked-files=all"));
    return { head, dirty, prefix: git("rev-parse", "--show-prefix").slice(0, -1) };
  } catch (err) {
    if (required) throw err;
    return null;
  }
}

function changes(base, id) {
  requireInput(typeof base === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(base), "base must be a full Git commit SHA");
  requireInput(git("rev-parse", "--show-prefix") === "\n", "verify must run at the Git worktree root");
  git("merge-base", "--is-ancestor", base, "HEAD");
  requireInput(!git("ls-files", "--unmerged", "-z"), "resolve unmerged files before verification");
  // Both sides of a rename count. NUL records retain spaces, Unicode and
  // literal arrows that would be ambiguous in git status text.
  const diff = git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-status", "-z", base, "--").split("\0");
  const byFile = new Map();
  for (let i = 0; i < diff.length - 1; i += 2) {
    const status = diff[i];
    byFile.set(diff[i + 1], status === "A" ? "added" : status === "D" ? "removed" : "changed");
  }
  for (const file of git("ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean)) {
    byFile.set(file, byFile.has(file) ? "changed" : "added");
  }
  return [...byFile.keys()].sort().map((file) => ({ file, change: byFile.get(file), packetId: id, nodeId: null }));
}

function compare(baseline, { absRoot, envelope }) {
  if (!baseline) return null;
  const { byEntry } = threadContexts(envelope, absRoot, loadConstraints(absRoot));
  return baseline.packets.map(({ entryPointId, contract, boundaries }) => {
    requireInput(typeof entryPointId === "string" && boundaries, "invalid analysis packet");
    const current = byEntry.get(entryPointId);
    if (!current) return { entryPointId, status: "missing" };
    if (!contract) return { entryPointId, status: "unknown" };
    const after = summarizeContract(current.contract);
    const counts = boundaryCounts(current.thread);
    const differences = [];
    for (const field of ["params", "returns", "unattributed", "resolutionGaps", "runtimeDispatch", "uncaptured"]) {
      const before = Object.hasOwn(counts, field) ? boundaries[field] : contract[field];
      const value = Object.hasOwn(counts, field) ? counts[field] : after[field];
      requireInput(field === "returns" ? before === null || typeof before === "string" : Number.isInteger(before),
        "invalid baseline field: " + field);
      if (before !== value) differences.push({ field, before, after: value });
    }
    return { entryPointId, status: differences.length ? "changed" : "unchanged", differences };
  });
}

export function verify(packet, baseline, load) {
  fields(packet, ["version", "id", "base", "writes"]);
  const id = identifier(packet.id);
  const writes = new Set(fileList(packet.writes));
  const revision = checkout(true);
  const entries = changes(packet.base, id);
  if (baseline) requireInput(baseline.action === "analyse" && baseline.advisory === true && baseline.revision?.head === packet.base
    && baseline.revision.dirty === false && baseline.revision.prefix === "" && Array.isArray(baseline.packets), "expected a clean work analyse baseline at packet.base from the Git root");
  const files = entries.map((e) => e.file);
  const outside = files.filter((f) => !writes.has(f));
  const loaded = load(), root = loaded.absRoot;
  const affected = runAffected({ root, files, loaded });
  const checks = runConstraintChecks({ root, loaded, commit: revision.head, delta: { entries, complete: true } });
  const contracts = compare(baseline, loaded);
  const after = checkout(true);
  requireInput(after.head === revision.head && after.dirty === revision.dirty &&
    JSON.stringify(changes(packet.base, id)) === JSON.stringify(entries), "checkout changed during verification");
  const result = outside.length ? "out-of-scope" : checks.exitCode === 1 ? "violated" : !files.length ? "no-change" : "review";
  return { id, base: packet.base, revision, result, changed: files, outside, contracts, affected, checks,
    partialParses: loaded.partialParses, testsExecuted: false };
}
