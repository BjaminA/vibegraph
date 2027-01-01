// The prompt hook's rule block under its budget (scripts/cli/rule_block.mjs).
//
// The defect (2026-11-10): every rule ROUTED to a thread was recorded as sent,
// so a rule the 6,000-character budget cut was never sent again and the hook
// log said it had been delivered. Then h012: (a) a rule session-start listed
// is not repeated in the prompt's block, (b) the block is filled scope-first,
// so the budget cuts the project-wide tail and never a rule anchored to the
// routed thread's own files.
//
// The project: more project-wide rules than the budget holds, and one rule
// scoped to the edited file, stated last (the shape of the bench's D1 task).
//
//   npm run test:hooks-rule-budget
import "./helpers/private_tmp.mjs";
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { runHook, INLINE_CAP } from "../scripts/cli/hooks.mjs";
import { threadRuleBlock, noteRules } from "../scripts/cli/rule_block.mjs";
import { hookLogPath } from "../scripts/cli/hook_log.mjs";
import { decideDocTrust } from "../src/server/doc_trust.ts";

let base, root;
const rule = (id, scope, text) => ({ id, kind: "invariant", text, scope, source: "human", createdAt: "2026-11-10T00:00:00.000Z" });
// long enough that the budget cannot fit it into what the fillers leave (the block skips a line that does not fit and tries the next)
const LATE = `Job names stay upper-cased: downstream keys depend on it. ${"A renamed or lower-cased job orphans every key written under the old spelling, and nothing reports it. ".repeat(4).trim()}`;
const filler = (i) => rule(`f${i}`, { all: true }, `Process rule ${i}: ${"before finishing, run the review step the maintainers describe and say what it found ".repeat(3).trim()}.`);
// two short project-wide rules first: session-start lists them WHOLE (a long one it cuts at 240 characters)
const SHORT = [rule("s1", { all: true }, "Never commit a generated file."), rule("s2", { all: true }, "Keep the changelog current.")];
const RULES = [...SHORT, ...Array.from({ length: 30 }, (_, i) => filler(i + 1)), rule("late", { files: ["app/core.py"] }, LATE)];
const FLAGS = ["VG_PROMPT_DEDUP", "VG_RULES_SCOPE_FIRST"];

before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-rulebudget-"));
  root = join(base, "proj");
  process.env.VG_CACHE_DIR = join(base, "cache");
  mkdirSync(join(root, "app"), { recursive: true });
  mkdirSync(join(root, ".vibegraph"));
  writeFileSync(join(root, "app/__init__.py"), "");
  writeFileSync(join(root, "app/core.py"), 'def run_job(name):\n    return name.upper()\n\n\nif __name__ == "__main__":\n    run_job("x")\n');
  writeFileSync(join(root, ".vibegraph/constraints.json"), JSON.stringify({ version: "1", constraints: RULES }, null, 2));
  decideDocTrust(root, "all", true, { who: "test" });
  const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; for (const f of FLAGS) delete process.env[f]; });
beforeEach(() => { for (const f of FLAGS) delete process.env[f]; });

const hook = (event, input) => runHook(event, input, { absRoot: root, pipeline: {}, log: true });
const ctxOf = (r) => r?.json?.hookSpecificOutput?.additionalContext ?? "";
const PROMPT = "make run_job in app/core.py strip the name first";
const old = () => { for (const f of FLAGS) process.env[f] = "0"; };
const lastLog = (session) => readFileSync(hookLogPath(root), "utf-8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.session === session && e.event === "prompt").pop();

test("the block says which rules it holds and which its budget cut", () => {
  old(); // statement order
  const rb = threadRuleBlock(RULES, new Set(["f1"]));
  assert.equal(rb.routed.length, 32, "f1 is already held");
  assert.ok(rb.cut.includes("late") && rb.cut.length > 5, "statement order cuts the tail");
  assert.equal(rb.included.length + rb.cut.length, 32);
  for (const id of rb.cut) assert.ok(!rb.text.includes(`rule ${id.slice(1)}:`) || id === "late");
  assert.match(rb.text, /omitted rules are sent the next time/);
  const trace = {}; noteRules(trace, rb);
  assert.deepEqual([trace.ruleFit.routed.length, trace.ruleFit.sent.length, trace.ruleFit.cut.length], [32, rb.included.length, rb.cut.length]);
});

test("defect: a cut rule is not recorded as sent, the log says so, and the next prompt sends it", () => {
  old(); // statement order, no dedup: the late rule is cut on the first prompt
  const first = ctxOf(hook("prompt", { session_id: "d", prompt: PROMPT }));
  assert.doesNotMatch(first, /Job names stay upper-cased/, "cut by the budget");
  assert.match(first, /more constraint\(s\) omitted/);
  const log = lastLog("d");
  assert.ok(log.rules.cut.includes("late"), "the log names what was cut");
  assert.ok(!log.sent.rules.includes("late"), "and does not call it sent (it did: the defect)");
  assert.equal(log.rules.routed, 33);
  const second = ctxOf(hook("prompt", { session_id: "d", prompt: `and keep run_job in app/core.py short` }));
  assert.match(second, /Job names stay upper-cased/, "sent with the next prompt that routes there (never, before)");
  assert.ok(lastLog("d").sent.rules.includes("late"));
});

test("h012a: a rule session-start gave whole is not repeated at the prompt; a truncated one still is", () => {
  const start = ctxOf(hook("session-start", { session_id: "a", source: "startup" }));
  assert.match(start, /\[s1 · invariant\] Never commit a generated file\./);
  assert.match(start, /\[f1 · invariant\] Process rule 1: .*…/, "a long rule is cut there");
  process.env.VG_RULES_SCOPE_FIRST = "0";
  const p = ctxOf(hook("prompt", { session_id: "a", prompt: PROMPT }));
  assert.doesNotMatch(p, /Never commit a generated file|Keep the changelog current/, "given whole at the start");
  assert.match(p, /2 more rule\(s\) for this thread were given in full at the start of the session/);
  assert.match(p, /Process rule 1: .*say what it found\./, "the truncated one arrives whole");
  assert.ok(!lastLog("a").sent.rules.includes("s1"), "not counted as sent by the prompt");
});

test("h012a: with no session-start in the record, or with the flag off, nothing is held back", () => {
  process.env.VG_RULES_SCOPE_FIRST = "0";
  assert.match(ctxOf(hook("prompt", { session_id: "b", prompt: PROMPT })), /Never commit a generated file/, "no session-start seen");
  hook("session-start", { session_id: "c", source: "startup" });
  process.env.VG_PROMPT_DEDUP = "0";
  assert.match(ctxOf(hook("prompt", { session_id: "c", prompt: PROMPT })), /Never commit a generated file/, "flag off");
  delete process.env.VG_PROMPT_DEDUP;
  // a compaction lists the rules again, so the session holds them again
  hook("session-start", { session_id: "e", source: "startup" });
  assert.match(ctxOf(hook("session-start", { session_id: "e", source: "compact" })), /Never commit a generated file/);
});

test("h012b: the rule scoped to the thread's file is in the first prompt; the budget cuts project-wide rules", () => {
  hook("session-start", { session_id: "s", source: "startup" });
  const p = ctxOf(hook("prompt", { session_id: "s", prompt: PROMPT }));
  assert.match(p, /Job names stay upper-cased/, "the scoped rule, stated last, is sent");
  const lines = p.split("\n").filter((l) => l.startsWith("- [invariant"));
  assert.match(lines[0], /Job names stay upper-cased/, "and leads the block");
  assert.match(p, /omitted rules, all project-wide, are sent the next time/);
  const log = lastLog("s");
  assert.ok(log.sent.rules.includes("late") && !log.rules.cut.includes("late"));
  assert.ok(log.rules.cut.every((id) => id.startsWith("f")), "only project-wide rules are cut");
  assert.ok(p.length <= INLINE_CAP);
});

test("h012b: within each group statement order holds, and the flag off is the old order", () => {
  const scoped = (id) => ({ id, kind: "invariant", text: `${id} text`, scope: { files: ["a.py"] }, source: "human" });
  const wide = (id) => ({ id, kind: "invariant", text: `${id} text`, scope: { all: true }, source: "human" });
  const list = [wide("w1"), scoped("x1"), wide("w2"), scoped("x2")];
  assert.deepEqual(threadRuleBlock(list, new Set()).included, ["x1", "x2", "w1", "w2"]);
  process.env.VG_RULES_SCOPE_FIRST = "0";
  assert.deepEqual(threadRuleBlock(list, new Set()).included, ["w1", "x1", "w2", "x2"]);
});
