// runs-through (2026-10-28, src/server/runs_through.ts, from a field review: a
// dispatcher metered paid scripts by a literal table, and an MCP tool ran the
// same script through its orchestrator, so no charge was made). Fixture
// test/fixtures/trust/metered_demo (its README says what each file is for).
//
//   npm run test:runs-through
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { checkConstraint, describeCheck, isConstraintCheck } from "../src/server/constraint_grammar.ts";
import { tableKeys } from "../src/server/runs_through.ts";

const ROOT = "test/fixtures/trust/metered_demo";
const RULE = { rule: "runs-through", table: { file: "bin/tool", name: "METERED" }, through: "bin/tool", as: ["tool-metered"] };
let cache;
const factsOf = (root) => { const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope; return buildQualityFacts({ envelope: env, root, commit: "test", stack: buildStackIndex(env, root) }); };
let facts;
before(() => { cache = mkdtempSync(join(tmpdir(), "vg-meter-cache-")); process.env.VG_CACHE_DIR = cache; facts = factsOf(ROOT); });
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("the protected set is read from the dispatcher's own table", () => {
  assert.deepEqual(tableKeys(facts.irFiles, "bin/tool", "METERED"), ["company:accounts/run_ocr.sh"]);
  assert.equal(describeCheck(RULE), "every run of the scripts in METERED (bin/tool) goes through bin/tool as tool-metered");
});

test("a second path to paid work that skips the meter is violated; the page that names the metered tier is not", () => {
  const r = checkConstraint(facts, RULE);
  assert.equal(r.verdict, "violated");
  assert.match(r.reason, /^1 chain\(s\) run a protected script without bin\/tool as tool-metered, every hop naming its next step: mcp\/src\/server\.ts:ocr_filings → scripts\/accounts\/run_ocr\.sh:module \(first hop mcp\/src\/server\.ts:8\)\.$/);
  assert.deepEqual(r.offenders, ["mcp/src/server.ts:8"], "list_filings runs the orchestrator for list.sh only, so its chain into run_ocr.sh is not its");
});

test("the tier matters: named as the public tier, the page is a bypass too", () => {
  const r = checkConstraint(facts, { ...RULE, as: ["tool-public"] });
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders.sort(), ["mcp/src/server.ts:8", "web/app/ocr/page.tsx:5"]);
});

test("once the tool goes through the meter, the same rule passes", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-meter-fix-"));
  try {
    cpSync(ROOT, tmp, { recursive: true });
    const p = join(tmp, "mcp/src/server.ts");
    writeFileSync(p, readFileSync(p, "utf-8").replace('execFileSync("bash", ["orchestrators/company.sh", "accounts/run_ocr.sh"])', 'execFileSync("tool-metered", ["company", "accounts/run_ocr.sh"])'));
    const r = checkConstraint(factsOf(tmp), RULE);
    assert.equal(r.verdict, "pass", r.reason);
    assert.match(r.reason, /every chain into 1 protected script\(s\) passes bin\/tool as tool-metered/);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("a call that runs the orchestrator without naming a script is a possible bypass: unverifiable, never violated", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-meter-maybe-"));
  try {
    cpSync(ROOT, tmp, { recursive: true });
    const p = join(tmp, "mcp/src/server.ts");
    const fixed = readFileSync(p, "utf-8").replace('execFileSync("bash", ["orchestrators/company.sh", "accounts/run_ocr.sh"])', 'execFileSync("tool-metered", ["company", "accounts/run_ocr.sh"])');
    writeFileSync(p, fixed.replace("export { server };", 'server.registerTool("rerun", { description: "rerun a job" }, async ({ rel }) => {\n  const out = execFileSync("bash", ["orchestrators/company.sh", rel]);\n  return { content: [{ type: "text", text: String(out) }] };\n});\n\nexport { server };'));
    const r = checkConstraint(factsOf(tmp), RULE);
    assert.equal(r.verdict, "unverifiable", r.reason);
    assert.match(r.reason, /no chain is known to skip bin\/tool as tool-metered, but 1 more chain\(s\) run an orchestrator that can run one, from a call that names none of its scripts: mcp\/src\/server\.ts:rerun → /);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("what it cannot find is unverifiable, never a pass", () => {
  assert.equal(checkConstraint(facts, { ...RULE, table: { file: "bin/tool", name: "PAID" } }).verdict, "unverifiable");
  assert.equal(checkConstraint(facts, { ...RULE, through: "bin/missing" }).verdict, "unverifiable");
  assert.equal(checkConstraint(facts, { rule: "runs-through", scripts: ["accounts/nope.sh"], through: "bin/tool" }).verdict, "unverifiable");
  assert.equal(checkConstraint({ ...facts, execGraph: undefined }, RULE).verdict, "unverifiable");
  assert.equal(isConstraintCheck(RULE), true);
  assert.equal(isConstraintCheck({ rule: "runs-through", through: "bin/tool" }), false, "what is protected must be said");
});
