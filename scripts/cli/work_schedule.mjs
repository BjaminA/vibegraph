// External schedulers own their state. Compute a single recommendation from
// the submitted snapshot, without mutating a work-run or approving a stage.
import { pendingStages, validateBuildPlan } from "../../src/server/build_plan.ts";
import { firstConflict, MAX_LANES } from "../../src/server/work_run.ts";

export function requireInput(condition, reason) {
  if (!condition) throw new Error(reason);
}

export function fields(value, names) {
  requireInput(value && typeof value === "object" && !Array.isArray(value), "expected a JSON object");
  for (const key of Object.keys(value)) requireInput(names.includes(key), "unknown field: " + key);
}

export function identifier(id) {
  requireInput(typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(id), "invalid worker id");
  return id;
}

export function fileList(files) {
  requireInput(Array.isArray(files) && files.length <= 10000, "expected an array of up to 10000 file paths");
  for (const path of files) {
    requireInput(typeof path === "string" && path.length <= 4096 && !/[\\:*?\x00-\x1f]/.test(path)
      && path.split("/").every((s) => s && s !== "." && s !== ".." && s.toLowerCase() !== ".git"),
    "expected exact project-relative file paths using /");
  }
  return [...new Set(files)].sort();
}

export function roadmap(plan) {
  const invalid = validateBuildPlan(plan);
  requireInput(!invalid, invalid);
  const ready = [], blocked = [];
  for (const { item, missing } of pendingStages(plan)) {
    if (missing.length) blocked.push({ id: item.id, missing });
    else ready.push(item.id);
  }
  return { ready, blocked, ratifiedAt: plan.ratifiedAt ?? null,
    stages: plan.items.map(({ id, status, needs }) => ({ id, status, needs })) };
}

const active = (w) => w.status === "running" || w.status === "awaiting-review";

function validateWorkers(workers) {
  requireInput(Array.isArray(workers) && workers.length > 0 && workers.length <= 256, "expected 1 to 256 workers");
  const byId = new Map();
  for (const w of workers) {
    fields(w, ["id", "needs", "reads", "writes", "status"]);
    identifier(w.id);
    requireInput(!byId.has(w.id), "duplicate worker: " + w.id);
    requireInput(["pending", "running", "awaiting-review", "done", "failed", "skipped"].includes(w.status), "bad status: " + w.id);
    requireInput(Array.isArray(w.needs) && w.needs.length <= workers.length, "expected needs array: " + w.id);
    for (const id of w.needs) identifier(id);
    if (w.reads !== null) fileList(w.reads);
    if (w.writes !== null) fileList(w.writes);
    byId.set(w.id, w);
  }
  const visited = new Set(), visiting = new Set();
  function visit(id) {
    requireInput(byId.has(id), "missing dependency: " + id);
    requireInput(!visiting.has(id), "dependency cycle at " + id);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dep of byId.get(id).needs) visit(dep);
    visiting.delete(id);
    visited.add(id);
  }
  for (const w of workers) visit(w.id);
  return byId;
}

export function schedule(input) {
  fields(input, ["version", "workers", "parallel"]);
  const { workers, parallel = 1 } = input;
  requireInput(Number.isInteger(parallel) && parallel >= 1 && parallel <= MAX_LANES, "parallel must be 1.." + MAX_LANES);
  const byId = validateWorkers(workers);
  const missing = (w) => w.needs.filter((id) => byId.get(id).status !== "done");
  const known = (w) => w.reads !== null && w.writes !== null;
  const held = workers.filter(active);
  requireInput(held.length <= parallel, "more active workers than lanes");
  const ready = [], blocked = [], unknown = [], conflicts = [];
  for (const w of workers) {
    if (active(w) || w.status === "done") requireInput(!missing(w).length, "unsatisfied dependency on active or done worker: " + w.id);
    if ((active(w) || w.status === "pending") && !known(w)) unknown.push(w.id);
  }
  for (const [i, w] of held.entries()) {
    for (const other of held.slice(0, i)) {
      const hit = known(w) && known(other) && firstConflict(w, other);
      if (hit) conflicts.push({ id: w.id, with: other.id, ...hit });
    }
  }
  const uncertain = held.find((w) => !known(w));
  // Input order breaks ties. Reserve each recommended lane immediately.
  for (const w of workers) {
    if (w.status !== "pending" || !known(w)) continue;
    const deps = missing(w);
    if (deps.length) blocked.push({ id: w.id, reason: "dependency", missing: deps });
    else if (uncertain) blocked.push({ id: w.id, reason: "unknown-active-scope", with: uncertain.id });
    else if (conflicts.length) blocked.push({ id: w.id, reason: "active-conflict" });
    else {
      const hit = held.map((other) => {
        const collision = firstConflict(w, other);
        return collision && { id: w.id, with: other.id, ...collision };
      }).find(Boolean);
      if (hit) blocked.push(hit);
      else if (held.length >= parallel) blocked.push({ id: w.id, reason: "capacity" });
      else {
        ready.push(w.id);
        held.push(w);
      }
    }
  }
  return { parallel, ready, blocked, unknown, conflicts, active: workers.filter(active).map((w) => w.id) };
}
