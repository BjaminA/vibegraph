// vg-readme Phase 1, the marked block on strings (scripts/cli/readme_block.mjs):
// markers found or refused, a hand edit detected, the splice keeping every byte
// outside the markers, the cap refusing whole units and naming them.
//
//   npm run test:readme-sync
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_BLOCK, END, bodyDiff, bytes, editedByHand, findBlock, fitUnits, hash16, renderBlock, splice } from "../scripts/cli/readme_block.mjs";

const PERSON = "# Guide\n\nWritten by the team. Keep `x` small.\n\n";
const AFTER = "\n\n## Later notes\nAlso the team's.\n";

test("markers: absent, found, repeated or broken, never guessed", () => {
  assert.equal(findBlock("# just text\n").state, "absent");
  const f = findBlock(`${PERSON}${EMPTY_BLOCK}${AFTER}`);
  assert.equal(f.state, "found");
  assert.equal(f.body, "");
  assert.equal(editedByHand(f), false, "init's empty pair is not a hand edit");
  assert.equal(findBlock(`${EMPTY_BLOCK}\n${EMPTY_BLOCK}`).state, "multiple");
  assert.equal(findBlock(`${PERSON}<!-- vibegraph:begin -->\nno end`).state, "broken");
  assert.equal(findBlock(`${END}\n<!-- vibegraph:begin -->`).state, "broken");
  assert.equal(findBlock("<!-- vibegraph:begin hash=nothex -->\n<!-- vibegraph:end -->").state, "broken");
});

test("a splice keeps every byte outside the markers, CRLF included", () => {
  for (const eol of ["\n", "\r\n"]) {
    const before = `${PERSON}${EMPTY_BLOCK}${AFTER}`.replace(/\n/g, eol);
    const f = findBlock(before);
    const after = splice(before, f, renderBlock("## Derived\n\n- one\n- two", hash16("in"), f.eol));
    const g = findBlock(after);
    assert.equal(after.slice(0, g.start), before.slice(0, f.start));
    assert.equal(after.slice(g.end), before.slice(f.end));
    assert.equal(g.body, "## Derived\n\n- one\n- two");
    assert.equal(after.includes("\r\n") ? "\r\n" : "\n", eol);
    if (eol === "\r\n") assert.ok(!/[^\r]\n/.test(after), "no bare LF written into a CRLF file");
    assert.equal(editedByHand(g), false);
  }
});

test("a body changed after sync wrote it reads as a hand edit", () => {
  const text = renderBlock("- one\n- two", hash16("in"));
  const edited = text.replace("- two", "- two, said differently");
  assert.equal(editedByHand(findBlock(text)), false);
  assert.equal(editedByHand(findBlock(edited)), true);
  assert.equal(editedByHand(findBlock("<!-- vibegraph:begin -->\nsomeone wrote here\n<!-- vibegraph:end -->")), true);
});

test("the cap refuses whole units in order, names them, and never cuts one", () => {
  const units = [
    { id: "header", text: "## Derived" },
    { id: "c1", text: `- c1: ${"a".repeat(100)}` },
    { id: "c2", text: `- c2: ${"b".repeat(100)}` },
    { id: "c3", text: "- c3: short" },
  ];
  const note = (rest) => `### Not included: ${rest.map((u) => u.id).join(", ")}`;
  const outside = bytes(PERSON);
  const all = fitUnits(units, { cap: 10_000, outside, note });
  assert.deepEqual(all.refused, []);
  const frame = bytes(renderBlock("", "0".repeat(16)));
  const cap = outside + frame + bytes(`## Derived\n${units[1].text}\n${note(units.slice(2))}`);
  const r = fitUnits(units, { cap, outside, note });
  assert.deepEqual(r.kept, ["header", "c1"]);
  assert.deepEqual(r.refused, ["c2", "c3"], "c3 would fit alone, but nothing after a refused unit is added");
  assert.ok(r.body.endsWith("### Not included: c2, c3"));
  assert.ok(!r.body.includes("bbb"), "the refused unit is absent, not cut");
  assert.ok(outside + bytes(renderBlock(r.body, "0".repeat(16))) <= cap);
});

test("the diff names the section and the lines added and removed", () => {
  const d = bodyDiff("## Derived\n\n### Rules\n\n- c1 at a.py:3\n- c2", "## Derived\n\n### Rules\n\n- c1 at a.py:4\n- c2\n\n### Groups\n\n- api");
  assert.deepEqual(d, [
    { section: "Rules", added: ["- c1 at a.py:4"], removed: ["- c1 at a.py:3"] },
    { section: "Groups", added: ["- api"], removed: [] },
  ]);
});
