// A rule reworded from the Rules panel (2026-12-28): a person's Edit applies
// at once and does not ratify; "Ask Claude to rewrite" stores a PROPOSAL and
// leaves the rule alone; a revision is shown the last attempt and replaces it;
// a bad reply changes nothing.
//
//   npm run test:rule-rewrite
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConstraints } from "../src/server/constraint_store.ts";
import { handleRulesOp } from "../src/server/rules_server.ts";
import { PROPOSALS_OPEN, decideConstraintProposal, proposeConstraintEdit } from "../src/server/constraint_edit.ts";
import { ruleRewriteRun } from "../src/server/rule_rewrite.ts";
import { joinWhy, splitWhy } from "../src/shared/rule_readable.ts";

const TEXT = "Every status row carries a colour. (why: the UI styles with it directly)";
let root, prompts, changed;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vg-rewrite-")); prompts = []; changed = 0;
  mkdirSync(join(root, ".vibegraph"));
  writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [
    { id: "c3", kind: "invariant", text: TEXT, scope: { files: ["supabase/"] }, source: "agent", createdAt: "2026-12-01T00:00:00Z" }] }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const c3 = () => loadConstraints(root)[0];
const edit = (payload) => handleRulesOp(root, { payload: { op: "edit", id: "c3", ...payload } }, "Dana");
const ctx = (reply, over = {}) => ({
  root: () => root, claudeAvailable: () => true, person: () => "Dana", changed: () => { changed++; },
  run: async (p) => { prompts.push(p); return typeof reply === "string" || reply === null ? reply : JSON.stringify(reply); }, ...over,
});

test("joinWhy is splitWhy's inverse", () => {
  const s = splitWhy(TEXT);
  assert.equal(joinWhy(s.statement, s.why), TEXT);
  assert.equal(joinWhy(" Only this. ", " "), "Only this.");
});

test("Edit applies the words, keeps the reason readable, records who, and does not ratify", () => {
  const r = edit({ statement: "Colours are hex.", reason: "the UI reads them" });
  assert.equal(r.changed, true, r.error);
  assert.match(r.message, /ratify it when it reads right/);
  assert.equal(c3().text, "Colours are hex. (why: the UI reads them)");
  assert.equal(c3().source, "agent");
  assert.deepEqual(c3().scope, { files: ["supabase/"] });
  const ch = c3().changes.at(-1);
  assert.deepEqual([ch.field, ch.who, ch.by, ch.via, ch.before], ["text", "Dana", "human", "viewer", TEXT]);
});

test("Edit refuses an empty rule and an unchanged one", () => {
  assert.match(edit({ statement: "  " }).error, /needs its text/);
  assert.match(edit({ statement: "Every status row carries a colour.", reason: "the UI styles with it directly" }).error, /no change/);
  assert.equal(c3().text, TEXT);
});

test("a rewrite is a proposal: the rule stands until a person accepts", async () => {
  const r = await ruleRewriteRun(ctx({ text: "New colours are hex.", why: "", summary: "Allowed new colours." }), { id: "c3", guidance: "new colours are fine" });
  assert.deepEqual(r, { ok: true, id: "c3", proposal: "p1" });
  assert.equal(changed, 1);
  assert.match(prompts[0], /new colours are fine/);
  assert.match(prompts[0], /supabase\//, "the scope is shown");
  assert.equal(c3().text, TEXT);
  const p = c3().proposals[0];
  assert.equal(p.by, "agent");
  assert.equal(p.patch.text, "New colours are hex. (why: the UI styles with it directly)", "a reason left out is kept");
  assert.equal(p.why, 'You asked: "new colours are fine" Allowed new colours.');
  assert.equal(decideConstraintProposal(root, "c3", "p1", true).error, undefined);
  assert.match(c3().text, /^New colours are hex/);
});

test("a revision is shown the last attempt and replaces it", async () => {
  await ruleRewriteRun(ctx({ text: "First try.", why: "a" }), { id: "c3", guidance: "shorter" });
  const r = await ruleRewriteRun(ctx({ text: "Second try.", why: "b" }), { id: "c3", guidance: "name the tables", pid: "p1" });
  assert.equal(r.proposal, "p2");
  assert.match(prompts[1], /THE LAST REWRITE[\s\S]*First try\./);
  assert.deepEqual(c3().proposals.map((p) => p.id), ["p2"]);
  const ch = c3().changes.at(-1);
  assert.match(ch.why, /^asked for a revision of p1 .*now p2/, "the history keeps the attempt");
  assert.doesNotMatch(JSON.stringify(c3().changes), /rejected/, "asking for another attempt is not a rejection");
  assert.deepEqual([ch.who, ch.before, ch.after], ["Dana", { text: "First try. (why: a)" }, { text: "Second try. (why: b)" }]);
});

test("a rule with ten open proposals is refused before the model call; one of them can still be revised", async () => {
  for (let i = 0; i < PROPOSALS_OPEN; i++) proposeConstraintEdit(root, "c3", { text: `Version ${i}.` }, { by: "agent", why: "w" });
  const r = await ruleRewriteRun(ctx({ text: "One more." }), { id: "c3", guidance: "again" });
  assert.match(r.error, /already has 10 open proposals/);
  assert.equal(prompts.length, 0, "nothing spent");
  const v = await ruleRewriteRun(ctx({ text: "Version 3, better." }), { id: "c3", guidance: "better", pid: "p4" });
  assert.equal(v.proposal, "p11", v.error);
  assert.deepEqual([c3().proposals.length, c3().proposals[3].id], [10, "p11"]);
});

test("a proposal decided while the model ran: the new attempt stands on its own", async () => {
  await ruleRewriteRun(ctx({ text: "First try." }), { id: "c3", guidance: "shorter" });
  const c = ctx(null, { run: async () => { decideConstraintProposal(root, "c3", "p1", false, { who: "Dana" }); return JSON.stringify({ text: "Second try." }); } });
  assert.equal((await ruleRewriteRun(c, { id: "c3", guidance: "again", pid: "p1" })).proposal, "p2");
  assert.deepEqual(c3().proposals.map((p) => p.id), ["p2"]);
});

test("nothing changes on no input, no claude, a bad reply, the same words, or a proposal that moves more than words", async () => {
  const fails = async (c, ask, re) => { const r = await ruleRewriteRun(c, { id: "c3", guidance: "x", ...ask }); assert.equal(r.ok, false); assert.match(r.error, re); };
  await fails(ctx({}), { guidance: " " }, /say what should change/);
  await fails(ctx({}), { id: "c9" }, /no constraint c9/);
  await fails(ctx({}), { pid: "p7" }, /no open proposal p7/);
  await fails(ctx({}, { claudeAvailable: () => false }), {}, /claude CLI is unavailable/);
  assert.equal(prompts.length, 0, "refused before spending");
  await fails(ctx(null), {}, /./);
  await fails(ctx("I would rather not."), {}, /no rule text/);
  await fails(ctx({ text: "Every status row carries a colour." }), {}, /came back the same/);
  await fails(ctx({ text: "x".repeat(1300) }), {}, /over 1200/);
  assert.equal(c3().proposals, undefined);
  proposeConstraintEdit(root, "c3", { scope: { all: true } }, { by: "agent", why: "w" });
  await fails(ctx({ text: "y" }), { pid: "p1" }, /more than the rule's words/);
  assert.equal(c3().text, TEXT);
  assert.equal(changed, 0);
});
