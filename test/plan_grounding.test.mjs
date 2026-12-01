// A PLAN ITEM'S QUOTE against its sources now (2026-10-27,
// src/server/plan_grounding.ts): a drafted item keeps its quote and the
// sources it was found in; the plan check reads each source again and says
// when the quote has MOVED or its source is GONE. What cannot be read again (a
// page handed over by URL, the commit subjects) is not checked, never stale.
//
//   npm run test:plan-grounding
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { staleQuotes, quotedKey } from "../src/server/plan_grounding.ts";
import { emptyPlan } from "../src/server/plan_store.ts";
import { saveScope } from "../src/server/plan_scope_store.ts";
import { formatPlanMd } from "../src/server/plan_render.ts";

const proc = (id, groundedIn, groundedBy) => ({ id, kind: "backend", label: id, serves: "readings", at: `${id}/`, status: "proposed", groundedIn, groundedBy });
const QUOTE = "every reading is stored through the API";
const project = () => mkdtempSync(join(tmpdir(), "vg-grounding-"));

test("a quote still in its document holds; edited out it has moved; the file deleted, it is gone", () => {
  const root = project();
  try {
    writeFileSync(join(root, "README.md"), `# Pumps\n\nIn this project ${QUOTE}, never directly.\n`);
    const plan = { ...emptyPlan("Forecast pump wear"), processes: [proc("api", QUOTE, ["doc:README.md"])] };
    assert.deepEqual(staleQuotes(plan, root), []);
    const before = quotedKey(plan, root);
    writeFileSync(join(root, "README.md"), "# Pumps\n\nReadings go wherever they like.\n");
    assert.deepEqual(staleQuotes(plan, root), [{ section: "processes", id: "api", quote: QUOTE, sources: ["doc:README.md"], state: "moved" }]);
    rmSync(join(root, "README.md"));
    assert.equal(staleQuotes(plan, root)[0].state, "gone");
    assert.notEqual(quotedKey(plan, root), before, "the reconcile memo's key moves with the quoted file");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a quote held by ONE of its sources holds; what cannot be read again is not checked", () => {
  const root = project();
  try {
    writeFileSync(join(root, "README.md"), "nothing relevant here\n");
    writeFileSync(join(root, "HANDOVER.md"), `Note: ${QUOTE}.\n`);
    const plan = { ...emptyPlan("x"), processes: [
      proc("api", QUOTE, ["doc:README.md", "doc:HANDOVER.md"]),
      proc("web", "a page on the web says so", ["doc:https://example.com/docs"]),
      proc("log", "fix the readings", ["doc:recent commit subjects"]),
      proc("out", "outside the project", ["doc:../elsewhere.md"]),
      proc("old", null, undefined),
    ] };
    assert.deepEqual(staleQuotes(plan, root), []);
    // a dropped item is not checked
    const dropped = { ...plan, processes: [{ ...proc("gone", QUOTE, ["doc:MISSING.md"]), status: "dropped" }] };
    assert.deepEqual(staleQuotes(dropped, root), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the project's own sources: an agreed scope line dropped is gone; a rewritten description moves the quote", () => {
  const root = project();
  try {
    const line = (status) => ({ id: "s1", kind: "in", text: `the dashboard shows ${QUOTE}`, cites: [], status, by: "person", at: "2026-10-27T00:00:00.000Z", who: "Ben" });
    saveScope(root, { version: "1", lines: [line("agreed")], hashes: {}, history: [] });
    const plan = { ...emptyPlan("x"), description: "Pumps report wear; operators read forecasts.",
      processes: [proc("api", QUOTE, ["scope:s1"]), proc("web", "operators read forecasts", ["plan:description"])] };
    assert.deepEqual(staleQuotes(plan, root), []);
    saveScope(root, { version: "1", lines: [line("dropped")], hashes: {}, history: [] });
    assert.deepEqual(staleQuotes(plan, root).map((q) => [q.id, q.state]), [["api", "gone"]], "a dropped line grounds nothing");
    assert.deepEqual(staleQuotes({ ...plan, description: "Pumps report wear." }, root).map((q) => [q.id, q.state]), [["api", "gone"], ["web", "moved"]]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("plan check says which quotes no longer hold, and where they came from", () => {
  const plan = { ...emptyPlan("Forecast pump wear"), processes: [proc("api", QUOTE, ["doc:README.md"])] };
  const rec = { revision: 1, findings: [], counts: {}, limits: [], staleQuotes: [{ section: "processes", id: "api", quote: QUOTE, sources: ["doc:README.md"], state: "moved" }] };
  const md = formatPlanMd(plan, rec);
  assert.match(md, /## Quotes that no longer hold/);
  assert.match(md, new RegExp(`- processes \\*\\*api\\*\\*: "${QUOTE}" is no longer in .*README\\.md`));
});
