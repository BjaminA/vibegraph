// The tools arm's parity (bench/hypotheses/h006-tools-arm.md): a tool result and a
// routed payload are the same content, so if pull wins it wins on the mechanism.
// A real project, the real hooks, compared line by line, both ways.
//
//   npm run test:pull
import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { runHook } from "../scripts/cli/hooks.mjs";
import { pullTool } from "../scripts/cli/pull.mjs";
import { runSoftware } from "../scripts/cli/software.mjs";
import { applyPlanOps } from "../src/server/plan_ops.ts";
import { savePlan } from "../src/server/plan_store.ts";
actAsPerson(); // the seeding acts as a person (scripts/cli/actor.mjs)

const LONG = "Every read of a blob waits until it is READY, because a blob is readable only once its upload has finished and an early read returns a partial document that the caller would then cache for the rest of the session, which has happened in production more than once and cost a day each time it did so.";
const FIXTURE = "test/fixtures/software/sw_demo";
let tmp, root, sessionStart, prompt;
const ctx = (r) => r?.json?.hookSpecificOutput?.additionalContext ?? "";
const pull = (tool, input) => pullTool(tool, input, { absRoot: root, pipeline: {} });
const lines = (text) => text.split("\n").filter((l) => l.trim());
// a rule-block line whose rule session-start gave whole (h012a): the same rule, said once, in the orientation's form
const atStart = (l) => /^- \[[a-z-]+ · /.test(l) && sessionStart.includes(`] ${l.replace(/^- \[[^\]]*\] /, "")}`);

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), "vg-pull-"));
  process.env.VG_CACHE_DIR = join(tmp, "cache");
  root = join(tmp, "p");
  cpSync(FIXTURE, root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
  assert.equal((await runSoftware(["add", "ledgerbox", "--from", join(root, "docs/ledgerbox.md"), "--reply", join(root, "docs/reply.json"), "--root", root])).exitCode, 0);
  assert.equal((await runSoftware(["ratify", "ledgerbox", "--root", root])).exitCode, 0);
  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [
    { id: "c1", kind: "invariant", text: LONG, scope: { files: ["app.py"] }, source: "human", createdAt: "2026-11-05T00:00:00.000Z", note: "after the upload incident",
      check: { rule: "calls-through", target: "*.get_blob", through: "wait_ready" } },
    { id: "c2", kind: "invariant", text: "Only app.py talks to LedgerBox.", scope: { all: true }, source: "human", createdAt: "2026-11-05T00:00:00.000Z",
      checks: [{ rule: "import-only", tool: "ledgerbox", files: ["app.py"] }] },
    { id: "c3", kind: "invariant", text: "TIMEOUT stays at five seconds.", scope: { files: ["settings.py"] }, source: "human", createdAt: "2026-11-05T00:00:00.000Z" },
  ] }));
  writeFileSync(join(root, "settings.py"), "TIMEOUT = 5\n"); // a file no thread walks (h008)
  const plan = applyPlanOps(null, [{ op: "set-objective", text: "Reads never see a partial blob" }], "human").plan;
  assert.ok(savePlan(root, plan).path);
  sessionStart = ctx(runHook("session-start", { session_id: "s", source: "startup" }, { absRoot: root, pipeline: {} }));
  prompt = ctx(runHook("prompt", { session_id: "s", prompt: "change load in app.py please" }, { absRoot: root, pipeline: {} }));
  assert.ok(prompt.length < 9000, "the fixture stays under the cap, so the hook sends everything and the comparison is whole");
});
after(() => { rmSync(tmp, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("each tool returns what the prompt hook sent for it, byte for byte", () => {
  const threads = pull("threads", { query: "app.py" });
  const contract = threads.slice(threads.indexOf("## Thread contract"));
  assert.ok(contract.length > 200);
  assert.ok(prompt.includes(contract.split("\n\n### Thread")[0]), "the first thread's contract is a verbatim slice of the prompt payload");
  const rules = pull("rules", { query: "app.py" });
  // h012a: a rule session-start gave whole is not repeated in the prompt's block; its text is there
  for (const l of lines(rules.split("\n- [c")[0])) assert.ok(prompt.includes(l) || atStart(l), `the rule block's line is in the prompt, or its rule was given whole at session-start: ${l}`);
  assert.ok(prompt.includes(pull("spec", { tool: "ledgerbox", thread: "app.py" })), "the spec, on the routed threads, is a verbatim slice");
  assert.ok(prompt.includes(pull("plan")), "the plan block is a verbatim slice");
});

test("every line the prompt hook sends comes back from a tool: pull has no less", () => {
  const tools = new Set([
    ...lines(pull("threads", { query: "app.py" })), ...lines(pull("rules", { query: "app.py" })),
    ...lines(pull("spec", { tool: "ledgerbox", thread: "app.py" })), ...lines(pull("plan")),
  ]);
  const missing = lines(prompt).filter((l) => !tools.has(l) && !l.startsWith("VibeGraph (deterministic"));
  // A later thread's rule block is empty in the hook (a rule goes once per session), and
  // that is all that differs: what is left must be session bookkeeping, never content.
  assert.deepEqual(missing.filter((l) => !/^\(Its (contract|ratified skill) was already given|^\(Also matched|^\(\d+ more rule\(s\) for this thread were given in full at the start/.test(l)), []);
});

test("every line a tool returns is one a hook sends: pull has no more", () => {
  const hooks = new Set([...lines(prompt), ...lines(sessionStart)]);
  const extra = [
    ...lines(pull("threads", { query: "app.py" })), ...lines(pull("rules", { query: "app.py" })),
    ...lines(pull("spec", { tool: "ledgerbox", thread: "app.py" })), ...lines(pull("plan")),
  ].filter((l) => !hooks.has(l) && !atStart(l));
  // the one navigation line pull needs, because it has no second prompt to route on
  assert.deepEqual(extra.filter((l) => !l.startsWith("(Also through it:")), []);
});

test("the rule tool's verb line is the session-start line, long text cut the same way", () => {
  const verbs = lines(pull("rules", { query: "app.py" })).filter((l) => /^- \[c\d/.test(l));
  assert.equal(verbs.length, 2);
  for (const l of verbs) assert.ok(sessionStart.includes(l), `pinned against orientation.mjs: ${l.slice(0, 60)}`);
  assert.match(verbs[0], /… \(checked: calls-through\)$/);
  assert.match(pull("rules", { query: "app.py" }), /after the upload incident/, "and the reason, from the prompt hook's line");
});

test("payload: the contract's own lines, and no key the contract does not show", () => {
  const p = pull("payload", { query: "ledgerbox.get_blob" });
  assert.match(p, /get_blob/);
  for (const l of lines(p)) assert.ok(prompt.includes(l) || pull("threads", { query: "app.py" }).includes(l));
  assert.match(pull("payload", { query: "nothing_like_this" }), /No thread contract names/);
});

test("check: the stated rules over the tree, unverifiable said as unverifiable", () => {
  const c = pull("check");
  assert.match(c, /\[c2\] import-only/);
  assert.match(c, /\[c1\] calls-through/);
  assert.doesNotMatch(c, /undefined/);
});

test("a rule that names a file no thread walks comes back as the line session-start sent (h008)", () => {
  assert.match(pull("threads", { query: "settings.py" }), /No thread goes through/, "the fixture's premise");
  const got = lines(pull("rules", { query: "settings.py" }));
  assert.equal(got.length, 3, "c3, the scope.all rule c2, and the note");
  for (const l of got.filter((x) => !x.startsWith("(No thread VibeGraph traced"))) assert.ok(sessionStart.includes(l), `a line push delivers: ${l.slice(0, 60)}`);
  assert.match(got[0], /^- \[c2 /);
  assert.match(got[1], /^- \[c3 · invariant\] TIMEOUT stays/);
  process.env.VG_PULL_SCOPE = "0";
  try { assert.match(pull("rules", { query: "settings.py" }), /^- c2|Only app\.py talks/, "the flag off: the old global-only answer"); } finally { delete process.env.VG_PULL_SCOPE; }
  assert.doesNotMatch(pull("rules", { query: "docs/" }), /c3/, "a folder that holds no scoped file names no file rule");
});

test("an argument nothing answers is said, never empty", () => {
  assert.match(pull("threads", { query: "no_such_symbol" }), /No thread goes through/);
  assert.match(pull("spec", { tool: "nothing" }), /No ratified software spec/);
});
