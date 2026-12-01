// THE ARCHITECTURE BEING BUILT, on the map (2026-10-27,
// src/webview/system/arch_building.ts): what is being built is read from what
// VibeGraph runs (a roadmap stage the builder drafts, an Agent Manager run
// while Claude Code works), placed through the map's own placement, and a box
// the code adds is an arrival. On test/fixtures/plan/map_demo's plan: api at
// api/, forecaster at worker/, dashboard at web/ (not built), boundaries b1
// api → sqlite3, b3 dashboard → api.
//
//   npm run test:arch-building
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildingNow, processOfFile, buildingMarks, arrivals, arrivalSig, stageSource } from "../src/webview/system/arch_building.ts";

const plan = JSON.parse(readFileSync("test/fixtures/plan/map_demo/.vibegraph/plan.json", "utf-8"));
const roadmap = (status, builds) => ({ items: [{ id: "s1", capability: "x", needs: [], groundedIn: null, status, builds }] });
const run = (status, events, stage) => ({ status, events, ...(stage ? { stage } : {}) });
const edit = (tool, file) => ({ at: "", kind: "tool", tool, text: `${tool} ${file}`, file });
// the real map with the API built: plan check realised `api` through its entry point
const real = {
  version: "1", groups: [], edges: [{ id: "cluster:api:->tool:sqlite3", from: "cluster:api:", to: "tool:sqlite3", kind: "uses", protocol: "SQL", count: 1, threads: [], confidence: "fact", refs: [], source: "derived" }],
  unplaced: { tests: 0, unmatchedHops: 0, toolsPresentNotCalled: [], unattributedBoundaries: 0 },
  nodes: [
    { id: "cluster:api:", kind: "cluster", label: "api", sublabel: "", category: "backend", source: "derived", entryPoints: ["api/app.py:post_reading"], threads: [], refs: [] },
    { id: "cluster:worker:", kind: "cluster", label: "worker", sublabel: "", category: "backend", source: "derived", entryPoints: ["worker/forecast.py:forecast_all"], threads: [], refs: [] },
    { id: "tool:sqlite3", kind: "tool", tool: "sqlite3", label: "sqlite3", sublabel: "", category: "database", source: "derived", threads: [], refs: [] },
  ],
};
const rec = { findings: [
  { section: "processes", id: "api", verdict: "realised", detail: "", entryPoints: ["api/app.py:post_reading"] },
  { section: "processes", id: "dashboard", verdict: "not-built", detail: "" },
  { section: "stack", id: "sqlite3", verdict: "realised", detail: "" },
  { section: "boundaries", id: "b1", verdict: "realised", detail: "" },
] };

test("what is being built: a stage the builder drafts, an Agent Manager run while it works, nothing otherwise", () => {
  assert.deepEqual(buildingNow(roadmap("drafting", ["dashboard"]), null), [{ by: "stage s1, the roadmap's builder", ids: ["dashboard"], files: [] }]);
  assert.deepEqual(buildingNow(roadmap("gated", ["dashboard"]), null), [], "at the gate the builder waits for a person: nothing is being built");
  const events = [edit("Read", "api/app.py"), edit("Write", "web/page.tsx"), edit("Edit", "web/page.tsx"), { at: "", kind: "vg", vg: "edit", text: "after the edit", file: "worker/forecast.py" }];
  assert.deepEqual(buildingNow(roadmap("pending", ["dashboard"]), run("running", events, "s1")),
    [{ by: "stage s1, in Claude Code", ids: ["dashboard"], files: ["web/page.tsx", "worker/forecast.py"] }], "its stage's items and the files it wrote (a read is not building)");
  assert.equal(buildingNow(null, run("running", [], null))[0].by, "a Claude Code run");
  for (const s of ["waiting", "collecting", "awaiting-review", "accepted", "rejected", "failed"]) assert.deepEqual(buildingNow(null, run(s, events)), [], s);
});

test("a written file belongs to the process whose entry file or deepest folder holds it, never to a shared module", () => {
  assert.equal(processOfFile(plan, "web/page.tsx"), "dashboard");
  assert.equal(processOfFile(plan, "worker/forecast.py"), "forecaster");
  assert.equal(processOfFile(plan, "README.md"), null);
  const nested = { ...plan, processes: [...plan.processes, { id: "admin", kind: "frontend", label: "Admin", at: "web/admin/", status: "agreed" }] };
  assert.equal(processOfFile(nested, "web/admin/x.tsx"), "admin", "the deepest folder");
});

test("the marks, by view: Plan marks ghosts, Real marks real boxes only, Overlay both; what no box holds is said", () => {
  const src = [{ by: "stage s1, in Claude Code", ids: ["b3", "api"], files: ["web/page.tsx", "README.md"] }];
  const p = buildingMarks(src, plan, null, null, "plan");
  assert.deepEqual([...p.boxes.keys()].sort(), ["plan:api", "plan:dashboard"], "b3 marks its from end, dashboard; the file under web/ too");
  assert.deepEqual([...p.edges.keys()], ["plan:b3"]);
  assert.deepEqual(p.offMap, ["README.md"]);

  const o = buildingMarks(src, plan, rec, real, "overlay");
  assert.deepEqual([...o.boxes.keys()].sort(), ["cluster:api:", "plan:dashboard"], "the realised api is its real box");
  const r = buildingMarks(src, plan, rec, real, "real");
  assert.deepEqual([...r.boxes.keys()], ["cluster:api:"], "Real draws no ghost");
  assert.deepEqual(r.offMap, ["web/page.tsx", "README.md"], "on Real, the not-yet-built dashboard's file has no box");
  assert.deepEqual([...buildingMarks([{ by: "b", ids: ["b1"], files: [] }], plan, rec, real, "real").edges.keys()], ["cluster:api:->tool:sqlite3"], "a realised boundary is its real edge");
  // no plan at all: a file is matched to the real cluster whose entry file it is
  const bare = buildingMarks([{ by: "a Claude Code run", ids: [], files: ["worker/forecast.py"] }], null, null, real, "real");
  assert.deepEqual([...bare.boxes.keys()], ["cluster:worker:"]);
  assert.equal(buildingMarks([], plan, rec, real, "overlay").boxes.size, 0);
});

test("a roadmap stage is a source: its items marked, what no box stands for said", () => {
  const rm = { items: [{ id: "dash", capability: "x", needs: [], groundedIn: null, status: "pending", builds: ["b3", "sqlite3", "ghost"] }, { id: "none", capability: "y", needs: [], groundedIn: null, status: "pending" }] };
  assert.deepEqual(stageSource(rm, "dash"), { by: "stage dash", ids: ["b3", "sqlite3", "ghost"], files: [] });
  assert.deepEqual(stageSource(rm, "none").ids, [], "a stage that names nothing lights nothing");
  assert.equal(stageSource(rm, "nope"), null);
  const m = buildingMarks([stageSource(rm, "dash")], plan, rec, real, "real");
  assert.deepEqual([...m.boxes.keys()], ["tool:sqlite3"], "on Real: the realised tool; b3's from end, the dashboard, is not built");
  assert.deepEqual(m.unplaced, ["b3", "ghost"], "the boundary to an unbuilt process and an id the plan does not hold");
});

test("arrivals: a new box, or a planned item just realised; a reload arrives nothing", () => {
  const sig = (pairs) => new Map(pairs);
  const before = sig([["a", ""], ["b", ""], ["c", ""], ["d", ""]]);
  assert.deepEqual([...arrivals(before, sig([["a", ""], ["b", ""], ["c", ""], ["d", ""], ["e", ""]]))], ["e"]);
  assert.deepEqual([...arrivals(before, sig([["a", "realised"], ["b", ""], ["c", ""], ["d", ""]]))], ["a"]);
  assert.deepEqual([...arrivals(before, sig([["x", ""], ["y", ""], ["z", ""], ["a", ""]]))], [], "most of the map at once is a reload");
  assert.deepEqual([...arrivals(new Map(), sig([["a", ""]]))], [], "the first drawing is not an arrival");
  assert.equal(arrivalSig({ plannedAs: { verdict: "realised" } }), "realised");
  assert.equal(arrivalSig({}), "");
});
