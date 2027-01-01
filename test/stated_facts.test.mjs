// E7 (PLAN-M-EXPLAIN.md, 2026-12-08): stated facts, quoted from documents.
// Fixture test/fixtures/explain/explain_demo/docs/architecture.md (a goal, a
// governance table, where it runs). Pinned: a fact must quote the document's
// own words; a person's lands agreed, a model's waits; agreeing is a person's
// step (CLI and inbox); a fact whose quoted words are edited is STALE (the
// proposal's acceptance test 3), one whose passage only moved is not, a
// deleted document makes it GONE; the export writes facts.md.
//
//   npm run test:stated-facts
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFact } from "../scripts/cli/facts.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { findQuote, statedFacts } from "../src/server/stated_facts.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";

const tmp = mkdtempSync(join(tmpdir(), "vg-facts-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const copy = () => { const d = mkdtempSync(join(tmp, "p-")); cpSync("test/fixtures/explain/explain_demo", d, { recursive: true }); return d; };
const PERSON = { env: { NODE_TEST_CONTEXT: "1" } };
const MODEL = { env: { CLAUDECODE: "1" } };
const DOC = "docs/architecture.md";
const GOAL = ["add", "Reviewers see only the records a person must decide", "--topic", "goal", "--doc", DOC, "--quote", "so that a reviewer sees only the ones a person must decide"];
const GOV = ["add", "A person settles a disputed label", "--topic", "governance", "--doc", DOC, "--quote", "A disputed label | a person, in the review queue"];

test("findQuote: the line a quote starts on, across lines and table pipes; null when absent", () => {
  const text = "# T\n\nThe demo labels incoming records\nso that a reviewer sees only the ones.\n| A | b |\n";
  assert.equal(findQuote(text, "labels incoming records so that a reviewer"), 3);
  assert.equal(findQuote(text, "| A | b"), 5);
  assert.equal(findQuote(text, "a reviewer sees every record"), null);
});

test("a fact quotes the document's own words; a person's is agreed, a paraphrase is refused", () => {
  const root = copy();
  const r = runFact([...GOAL, "--root", root], PERSON);
  assert.equal(r.exitCode, 0, r.text);
  assert.match(r.text, /^agreed: Reviewers see only the records a person must decide \(STATED; goal-1\) — "so that a reviewer .*" \(docs\/architecture\.md:5\)$/m);
  const para = runFact(["add", "x", "--topic", "goal", "--doc", DOC, "--quote", "reviewers only see records needing a person", "--root", root], PERSON);
  assert.equal(para.exitCode, 1);
  assert.match(para.text, /the quote is not in docs\/architecture.md/);
  assert.match(runFact(["add", "x", "--topic", "goal", "--doc", "../outside.md", "--quote", "so that a reviewer sees", "--root", root], PERSON).text, /doc is a file in the project/);
  assert.match(runFact(["add", "x", "--topic", "mood", "--doc", DOC, "--quote", "so that a reviewer sees", "--root", root], PERSON).text, /topic is one of/);
});

test("a model's fact waits; agreeing is a person's step, in the CLI and the inbox, with the quote shown", () => {
  const root = copy();
  assert.match(runFact([...GOV, "--root", root], MODEL).text, /^PROPOSED/);
  assert.equal(statedFacts(root)[0].entry.status, "proposed");
  assert.equal(statedFacts(root)[0].entry.by, "agent");
  assert.equal(personOnlyStep("fact", ["agree", "governance-1"]), "fact agree");
  assert.equal(personOnlyStep("fact", ["add", "x"]), null, "proposing is anyone's");
  const item = buildInbox(root).find((i) => i.id === "registry:fact:governance-1");
  assert.ok(item, "the inbox lists it");
  assert.ok(item.detail.includes('"A disputed label | a person, in the review queue"'));
  assert.equal(decideInbox(root, "registry:fact:governance-1", "agree", { who: "ben", via: "terminal" }).ok, true);
  assert.equal(statedFacts(root)[0].entry.status, "ratified");
});

test("STALE when the quoted words are edited, fresh when the passage only moves, GONE with the document", () => {
  const root = copy();
  runFact([...GOAL, "--root", root], PERSON);
  runFact([...GOV, "--root", root], PERSON);
  const doc = join(root, DOC);
  const before = readFileSync(doc, "utf-8");
  writeFileSync(doc, `# Preface\n\nTwo lines added above.\n\n${before}`);
  const moved = statedFacts(root);
  assert.deepEqual(moved.map((f) => [f.entry.id, f.state.state, f.state.line]), [["goal-1", "fresh", 9], ["governance-1", "fresh", 16]]);
  writeFileSync(doc, before.replace("| A disputed label | a person, in the review queue |", "| A disputed label | the model, again |"));
  const edited = statedFacts(root);
  assert.equal(edited.find((f) => f.entry.id === "governance-1").state.state, "stale");
  assert.equal(edited.find((f) => f.entry.id === "goal-1").state.state, "fresh", "only the edited passage's facts");
  assert.match(runFact(["list", "--root", root]).text, /A person settles a disputed label .* \*\*STALE\*\*: the quoted words are no longer in docs\/architecture\.md/);
  rmSync(doc);
  assert.deepEqual(statedFacts(root).map((f) => f.state.state), ["gone", "gone"]);
});

test("the export writes facts.md by topic, STALE said, and its README line", () => {
  const root = copy();
  runFact([...GOAL, "--root", root], PERSON);
  runFact([...GOV, "--root", root], MODEL);
  exportKnowledge({ root, out: join(root, "k"), commit: "test" });
  const md = readFileSync(join(root, "k", "facts.md"), "utf-8");
  assert.match(md, /## What it is for\n\n- Reviewers see only .* \(STATED; goal-1\)/);
  assert.match(md, /## Who decides what\n\n- A person settles a disputed label \(PROPOSED by a model, not agreed; governance-1\)/);
  assert.match(readFileSync(join(root, "k", "README.md"), "utf-8"), /\*\*Stated facts:\*\* `facts.md` \(STATED\).*\(1 agreed, 1 waiting, 0 stale\)/);
  const bare = copy();
  exportKnowledge({ root: bare, out: join(bare, "k"), commit: "test" });
  assert.ok(!existsSync(join(bare, "k", "facts.md")));
});
