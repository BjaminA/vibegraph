// h011 (2026-11-09): a stated rule scoped to a file an edit touched reaches
// the session at that edit when nothing gave it before
// (scripts/cli/scope_rules_context.mjs). Built from the failure the bench's D1
// task showed: 128 rules, so session-start lists the first few; a prompt that
// routes to a code thread; a rule scoped to docs/, which no thread walks; and
// the docs edit made through Bash. Before the change no hook said that rule;
// the first case pins that, with the flag off.
//
//   npm run test:hooks-scope
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { runHook, INLINE_CAP } from "../scripts/cli/hooks.mjs";
import { withScopeRules } from "../scripts/cli/scope_rules_context.mjs";
import { decideDocTrust } from "../src/server/doc_trust.ts";

let base, root;
const at = "2026-11-09T00:00:00.000Z";
const rule = (id, scope, text) => ({ id, kind: "invariant", text, scope, source: "human", createdAt: at });
const DOCS = "Do not describe an unreleased option under docs/ in the feature change; the docs go in a separate pull request merged with the release.";

before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-h011-"));
  root = join(base, "proj");
  process.env.VG_CACHE_DIR = join(base, "cache");
  mkdirSync(join(root, "app"), { recursive: true });
  mkdirSync(join(root, "docs"));
  mkdirSync(join(root, ".vibegraph"));
  writeFileSync(join(root, "app/__init__.py"), "");
  writeFileSync(join(root, "app/core.py"), 'def run_job(name):\n    return name.upper()\n\n\nif __name__ == "__main__":\n    run_job("x")\n');
  writeFileSync(join(root, "docs/guide.md"), "# Guide\n\nRun a job.\n");
  // c1 and f0 are listed at session-start (first); twenty long rules then use
  // up the list's room, so c2 is left to "… more", as c31 was on D1. c1 also
  // reaches the prompt through its thread (the prompt cuts the end of a long
  // rule list, so it goes first).
  const filler = (i) => rule(`f${i}`, { all: true }, `Filler rule ${i}: ${"keep the module boundaries as the maintainers drew them, and say why in the change ".repeat(3).trim()}.`);
  const constraints = [
    rule("c1", { files: ["app/core.py"] }, "Job names stay upper-cased: downstream keys depend on it."),
    rule("f0", { files: ["docs/"] }, "Docs pages keep one H1 each."),
    ...Array.from({ length: 20 }, (_, i) => filler(i + 1)),
    rule("c2", { files: ["docs/"] }, DOCS),
  ];
  writeFileSync(join(root, ".vibegraph/constraints.json"), JSON.stringify({ version: "1", constraints }, null, 2));
  decideDocTrust(root, "all", true, { who: "test" });
  const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; delete process.env.VG_PUSH_SCOPE; });

const hook = (event, input) => runHook(event, input, { absRoot: root, pipeline: {} });
const ctxOf = (r) => r?.json?.hookSpecificOutput?.additionalContext ?? r?.block ?? "";
const restore = () => execFileSync("git", ["checkout", "-q", "--", "."], { cwd: root });
const bashEdit = (session) => { appendFileSync(join(root, "docs/guide.md"), "\nThe new `--strict` option.\n"); return hook("post-edit", { session_id: session, tool_name: "Bash", tool_input: { command: "python - <<'EOF' … docs/guide.md" } }); };
const start = (session) => {
  const s = ctxOf(hook("session-start", { session_id: session, source: "startup" }));
  const p = ctxOf(hook("prompt", { session_id: session, prompt: "make run_job in app/core.py strip the name and add a --strict option" }));
  return { s, p };
};

test("the D1 shape, flag off: no hook ever gives the docs rule (the failure as it was)", () => {
  process.env.VG_PUSH_SCOPE = "0";
  try {
    const { s, p } = start("off");
    assert.match(s, /\[f0 · invariant\]/, "the first rule is listed");
    assert.match(s, /… \d+ more/, "the list ran out of room");
    assert.doesNotMatch(s + p, /\[c2|separate pull request/, "neither session-start nor the prompt gives c2");
    assert.match(s, /Job names stay upper-cased/, "c1 reaches the session whole at session-start (so the prompt does not repeat it: h012a)");
    assert.doesNotMatch(ctxOf(bashEdit("off")), /separate pull request/, "the docs edit says nothing about c2");
  } finally { delete process.env.VG_PUSH_SCOPE; restore(); }
});

test("h011: the docs edit through Bash gives the docs rule, once, naming the file", () => {
  try {
    const { s, p } = start("on");
    assert.doesNotMatch(s + p, /separate pull request/);
    const r = bashEdit("on");
    const ctx = ctxOf(r);
    assert.equal(r.json.hookSpecificOutput.hookEventName, "PostToolUse");
    assert.match(ctx, /name a file this edit touched \(docs\/guide\.md\)/);
    assert.match(ctx, /- \[c2 · invariant\] Do not describe an unreleased option under docs\//);
    assert.doesNotMatch(ctx, /\[f0 ·/, "a rule session-start listed is not said again");
    assert.doesNotMatch(ctx, /\[c1 ·/, "c1 names app/core.py, not this file");
    assert.ok(ctx.length <= INLINE_CAP);
    assert.doesNotMatch(ctxOf(bashEdit("on")), /\[c2 ·/, "once per session");
  } finally { restore(); }
});

test("h011: an Edit-tool edit of a docs page gives it too; a rule the prompt sent is not repeated", () => {
  try {
    start("edit");
    appendFileSync(join(root, "docs/guide.md"), "\nMore.\n");
    const ctx = ctxOf(hook("post-edit", { session_id: "edit", tool_name: "Edit", tool_input: { file_path: join(root, "docs/guide.md") } }));
    assert.match(ctx, /\[c2 · invariant\]/);
    appendFileSync(join(root, "app/core.py"), "\n");
    const src = ctxOf(hook("post-edit", { session_id: "edit", tool_name: "Edit", tool_input: { file_path: join(root, "app/core.py") } }));
    assert.doesNotMatch(src, /these stated rules name a file|\[c1 ·/i, "c1 came at session-start");
  } finally { restore(); }
});

test("h011: after a compaction the docs rule is given again at the next docs edit", () => {
  try {
    start("compact");
    assert.match(ctxOf(bashEdit("compact")), /\[c2 ·/);
    restore();
    hook("session-start", { session_id: "compact", source: "compact" });
    assert.match(ctxOf(bashEdit("compact")), /\[c2 ·/, "the summary may have lost it");
  } finally { restore(); }
});

test("the note joins a block after its reason, and a context right after the header, both capped", () => {
  const cap = (t) => t.slice(0, 200);
  const note = "These stated rules name a file this edit touched (docs/x.md); they had not been given to this session:\n- [c2 · invariant] text";
  assert.equal(withScopeRules(null, null, "H", cap), null);
  assert.match(withScopeRules({ block: "B" }, note, "H", cap).block, /^B\n\n.*docs\/x\.md/s);
  const j = withScopeRules({ json: { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `H\n${"z".repeat(500)}` } } }, note, "H", cap);
  const c = j.json.hookSpecificOutput.additionalContext;
  assert.ok(c.startsWith(`H\n${note}`), "the note survives the cap");
  assert.equal(c.length, 200);
  assert.equal(withScopeRules(null, note, "H", cap).json.hookSpecificOutput.additionalContext, `H\n${note}`);
});
