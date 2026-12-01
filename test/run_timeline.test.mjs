// The hooked run as a timeline, its summary checked, what it changed in the
// plan (2026-10-26, from field use: a person could follow every step of the
// same work in a Claude Code conversation and saw "N tool calls" folded into
// one row in the Agent Manager; a stage's self-report was re-checked by hand;
// a planned rule's check could never read against what the stage built; the
// previous run was gone once the next began).
//
//   npm run test:run-timeline
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseStreamLine, hookLogEvent } from "../src/server/hooked_stream.ts";
import { attachResult, insertEvent, archiveHookedRun, listHookedRuns, loadArchivedRun } from "../src/server/hooked_run.ts";
import { summaryView, parseSummaryBlock, diffCounts } from "../src/server/run_summary.ts";
import { candidateChecks } from "../src/server/check_candidates.ts";
import { runImpact } from "../src/server/run_impact.ts";

const dir = mkdtempSync(join(tmpdir(), "vg-timeline-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const line = (o) => JSON.stringify(o);

test("the stream: the session's start, each call with its description and input, its result, thinking, whole text", () => {
  const init = parseStreamLine(line({ type: "system", subtype: "init", session_id: "s-1", model: "claude-x", mcp_servers: [{ name: "vibegraph", status: "connected" }] }));
  assert.deepEqual(init.init, { sessionId: "s-1", model: "claude-x", mcpServers: [{ name: "vibegraph", status: "connected" }] });
  const a = parseStreamLine(line({ type: "assistant", message: { content: [
    { type: "thinking", thinking: "the store decides the key" },
    { type: "tool_use", id: "t1", name: "Bash", input: { command: "npx vitest run lib/platform", description: "Run the platform tests" } },
    { type: "tool_use", id: "t2", name: "Edit", input: { file_path: "lib/platform/index.ts", old_string: "a\nb", new_string: "a\nb\nc\nd" } },
    { type: "text", text: `Reading the stores before writing the driver.\n${"x".repeat(1200)}` },
  ] } }));
  assert.deepEqual(a.events.map((e) => e.kind), ["thinking", "tool", "tool", "text"]);
  assert.equal(a.events[1].text, "Bash npx vitest run lib/platform", "the old one-line text stays");
  assert.equal(a.events[1].description, "Run the platform tests");
  assert.equal(a.events[1].callId, "t1");
  assert.deepEqual([a.events[2].file, a.events[2].delta], ["lib/platform/index.ts", { plus: 4, minus: 2 }]);
  assert.ok(a.events[3].text.length > 1200, "a closing account is no longer cut at 800 characters");
  const r = parseStreamLine(line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "9 passed\nall good" }], is_error: false }] } }));
  assert.deepEqual(r.results, [{ callId: "t1", ok: true, text: "9 passed\nall good", lines: 2 }]);
  const run = { events: a.events.map((e) => ({ at: "2026-10-26T10:00:01.000Z", ...e })) };
  assert.equal(attachResult(run, r.results[0]), true);
  assert.equal(run.events[1].result.text, "9 passed\nall good");
});

test("the hook log as timeline steps: what a message was sent, each edit's verdict, in their place by time", () => {
  assert.equal(hookLogEvent({ event: "prompt", sent: { contracts: ["store.ts:set"], rules: ["c29", "c30"] }, routed: [{ ep: "store.ts:set" }] }).text, "sent with the message: the contracts of store.ts:set; rules c29, c30");
  assert.equal(hookLogEvent({ event: "prompt", routed: [] }).text, "nothing new to send with the message");
  const pass = hookLogEvent({ event: "post-edit", file: "lib/a.ts", checked: 8, findings: { introduced: [], earlier: 0, blocked: [] } });
  assert.deepEqual([pass.verdict, pass.text, pass.file], ["pass", "after the edit of lib/a.ts: none of the 8 stated rules newly broken", "lib/a.ts"]);
  const blocked = hookLogEvent({ event: "post-edit", file: "lib/b.ts", findings: { introduced: [{ id: "c29", verdict: "violated", gates: true }], earlier: 1, blocked: ["c29"] } });
  assert.equal(blocked.verdict, "blocked");
  assert.match(blocked.text, /c29 newly violated, so the edit was stopped; 1 found earlier/);
  assert.deepEqual(blocked.rules, ["c29"]);
  assert.equal(hookLogEvent({ event: "stop", findings: { introduced: [{ id: "c12", verdict: "unverifiable" }], blocked: [] } }).verdict, "advisory");
  const run = { events: [{ at: "2026-10-26T10:00:01.000Z", kind: "tool", text: "a" }, { at: "2026-10-26T10:00:05.000Z", kind: "tool", text: "c" }] };
  insertEvent(run, { at: "2026-10-26T10:00:03.000Z", kind: "vg", text: "b" });
  assert.deepEqual(run.events.map((e) => e.text), ["a", "b", "c"]);
});

const changes = [
  { file: "lib/platform/index.ts", status: "added", diff: "+a\n+b\n+c" },
  { file: "docs/README.md", status: "modified", diff: "-old\n+new" },
];
const check = { rows: [{ id: "c1" }, { id: "c2" }], introduced: [] };

test("the summary block: files and rules verified, an unchanged file checked, tests claimed, a false claim said", () => {
  const text = "Done.\n```vg-run-summary\n" + JSON.stringify({
    files: [{ path: "lib/platform/index.ts", change: "new" }, { path: "lib/ghost.ts", change: "edited" }],
    gates: [{ name: "tests", command: "npx vitest run", result: "20 passed", ok: true }, { name: "rules", result: "8/8", ok: false }],
    unchanged: ["package.json", "docs/README.md"],
    choices: [{ text: "set rejects rather than falling back to browser storage", why: "a silent fallback hides the missing bridge" }],
    notDone: [{ text: "the native driver", stage: "native-driver" }],
  }) + "\n```";
  const v = summaryView(text, changes, check);
  assert.equal(v.parsed, true);
  assert.deepEqual(v.files.map((f) => [f.path, f.change, f.plus, f.minus, f.source]), [
    ["lib/platform/index.ts", "new", 3, 0, "verified"], ["docs/README.md", "edited", 1, 1, "verified"], ["lib/ghost.ts", "edited", 0, 0, "contradicted"],
  ]);
  assert.equal(v.files[1].note, "not in the session's summary");
  const g = Object.fromEntries(v.gates.map((x) => [x.name, x]));
  assert.deepEqual([g["stated rules"].source, g["stated rules"].ok], ["verified", true]);
  assert.deepEqual([g["package.json unchanged"].source, g["docs/README.md unchanged"].source], ["verified", "contradicted"]);
  assert.deepEqual([g.tests.source, g.tests.command], ["claimed", "npx vitest run"]);
  assert.equal(g.rules.source, "contradicted", "the session's word on the rules is set against VibeGraph's check");
  assert.equal(v.choices[0].why, "a silent fallback hides the missing bridge");
  assert.deepEqual(v.notDone, [{ text: "the native driver", stage: "native-driver" }]);
  const none = summaryView("All done, no block.", changes, check);
  assert.equal(none.parsed, false);
  assert.match(none.error, /no summary block/);
  assert.equal(none.files.length, 2, "the files are still VibeGraph's own reading");
  assert.match(parseSummaryBlock("```vg-run-summary\nnot json\n```").error, /not JSON/);
  assert.deepEqual(diffCounts("--- a\n+++ b\n+x\n-y\n-z"), { plus: 1, minus: 2 });
});

// a stage reached the native layer through a global, so a check naming the
// package could never read; the methods only its files call can
const facts = {
  references: [], definedNames: [], unresolved: [],
  importsByFile: { "lib/platform/index.ts": ["zod"], "app/page.ts": ["react"] },
  externalCalls: [
    { file: "lib/platform/index.ts", label: "window.Bridge.isNativePlatform", nodeId: "module/isNative.fn/call@0" },
    { file: "lib/platform/index.ts", label: "window.Bridge.getPlatform", nodeId: "module/platform.fn/call@0" },
    { file: "app/page.ts", label: "console.log", nodeId: "module/Page.fn/call@0" },
    { file: "app/page.ts", label: "window.Bridge.getPlatform", nodeId: "module/Page.fn/call@1" },
  ],
};

test("candidate checks: a method only the rule's files call, a package only they import; each dry-run passing", () => {
  const c = candidateChecks(facts, ["lib/platform/"], { thirdParty: (t) => t !== "react" });
  const described = c.map((x) => x.check);
  assert.ok(described.some((x) => x.rule === "callers-only" && x.target === "*.isNativePlatform"), JSON.stringify(described));
  assert.ok(!described.some((x) => x.target === "*.getPlatform"), "a method called outside the rule's files is no guard");
  assert.ok(described.some((x) => x.rule === "import-only" && x.tool === "zod"));
  assert.deepEqual(candidateChecks(facts, []), []);
});

test("the plan impact: stages unblocked; a planned rule the run left uncheckable, with checks that read", () => {
  const plan = { policies: [
    { id: "p1", text: "web code reaches native APIs only through lib/platform/", why: "one bridge", status: "agreed", check: { rule: "import-only", tool: "native-core", files: ["lib/platform/", "mobile/"] } },
    { id: "p2", text: "elsewhere", why: "x", status: "agreed", check: { rule: "import-only", tool: "other", files: ["server/"] } },
  ] };
  const roadmap = { items: [{ id: "bridge", needs: [], status: "pending" }, { id: "camera", needs: ["bridge"], status: "pending" }, { id: "push", needs: ["bridge"], status: "built" }] };
  const out = runImpact({ changedFiles: ["lib/platform/index.ts"], stage: "bridge", roadmap, plan, facts, before: [], after: [], constraints: [] });
  assert.deepEqual(out[0], { kind: "unblocks", stages: ["camera"], text: "once stage bridge is marked built, camera can build" });
  const p1 = out.find((x) => x.rule === "plan:p1");
  assert.ok(p1, JSON.stringify(out));
  assert.match(p1.text, /planned rule p1 can't be checked against what this run built/);
  assert.ok(p1.candidates.some((x) => x.check.target === "*.isNativePlatform"));
  assert.ok(!out.some((x) => x.rule === "plan:p2"), "a rule whose files the run did not touch is not its impact");
  const drift = runImpact({ changedFiles: [], roadmap: null, plan: null, facts,
    before: [{ id: "c4", described: "d", verdict: "pass", reason: "" }], after: [{ id: "c4", described: "d", verdict: "unverifiable", reason: "no caller found" }],
    constraints: [{ id: "c4", check: { rule: "callers-only", target: "*.isNativePlatform", files: ["lib/platform/"] } }] });
  assert.equal(drift[0].rule, "c4");
  assert.match(drift[0].text, /c4's check read before this run and cannot be checked now: no caller found/);
});

test("earlier runs are kept, listed newest first, and capped", () => {
  const root = join(dir, "proj");
  for (let i = 0; i < 33; i++) archiveHookedRun(root, { version: 1, id: `h${(1000 + i).toString(36)}`, task: `task ${i}\nmore`, status: "accepted", model: "m", startedAt: `2026-10-26T10:${String(i).padStart(2, "0")}:00.000Z`, hooks: "injected", events: [], changes: [{ file: "a", status: "added", diff: "" }] });
  const listed = listHookedRuns(root);
  assert.equal(listed.length, 30);
  assert.equal(listed[0].task, "task 32");
  assert.equal(listed[0].files, 1);
  assert.equal(readdirSync(join(root, ".vibegraph", "hooked-runs")).length, 30);
  assert.equal(loadArchivedRun(root, listed[0].id).task, "task 32\nmore");
  assert.equal(loadArchivedRun(root, "../etc/passwd"), null);
  assert.equal(listHookedRuns(root, listed[0].id)[0].task, "task 31", "the current run is not listed among the earlier");
});
