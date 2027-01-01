// The decisions travel with the code (2026-10-23, from a field review: a
// project's .gitignore ignored all of `.vibegraph/`, so the ratified rules,
// specs, groups and Brief lived on one machine; a pull request could not carry
// them and `check` in CI had nothing to check). Pinned: an ignored stated file
// is named with the rule that ignores it, an uncommitted one is named as
// such, a committed set says nothing, a local-only file (models.json) and the
// generated knowledge/ are never asked for, and the setup guide carries it.
//
//   npm run test:decision-sharing
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decisionSharing, sharingAdvice } from "../src/server/stated_files.ts";
import { setupState } from "../src/server/setup_state.ts";
import { formatCheckReport } from "../scripts/cli/check.mjs";
import { orientation } from "../scripts/cli/orientation.mjs";

const root = mkdtempSync(join(tmpdir(), "vg-sharing-"));
after(() => rmSync(root, { recursive: true, force: true }));
const git = (...args) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
mkdirSync(join(root, ".vibegraph", "software"), { recursive: true });
mkdirSync(join(root, ".vibegraph", "knowledge"), { recursive: true });
writeFileSync(join(root, "app.py"), "def main():\n    return 1\n");
writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [] }));
writeFileSync(join(root, ".vibegraph", "software", "queue.json"), "{}");
writeFileSync(join(root, ".vibegraph", "models.json"), "{}");
writeFileSync(join(root, ".vibegraph", "knowledge", "README.md"), "generated");

test("outside a git repository there is nothing to say", () => {
  assert.equal(decisionSharing(root), null);
});

test("an ignored decision is named with the rule that ignores it; models.json and knowledge/ are not asked for", () => {
  git("init", "-q");
  writeFileSync(join(root, ".gitignore"), "node_modules/\n.vibegraph/\n");
  const s = decisionSharing(root);
  assert.deepEqual(s.ignored.map((i) => i.path).sort(), [".vibegraph/constraints.json", ".vibegraph/software/queue.json"]);
  assert.match(s.ignored[0].by, /^\.gitignore:2:\.vibegraph\/$/);
  assert.ok(!s.present.some((p) => /models\.json|knowledge/.test(p)), s.present.join());
  const advice = sharingAdvice(s);
  assert.match(advice, /ignored by git \(\.gitignore:2:\.vibegraph\/\): constraints\.json, software\/ \(1 file\)/);
  assert.match(advice, /a pull request cannot carry the ratified rules/);
  const step = setupState(root).steps.find((x) => x.id === "shared");
  assert.equal(step.status, "optional");
  assert.match(step.now.text, /the project's \.gitignore ignores them/);
  // 2026-11-03 (M-BINDINGS): said first in `check`, and where a hooked session reads
  assert.match(formatCheckReport({ sharing: advice, constraints: 0, classifications: 0, exitCode: 0 }), /^!! the project's decisions under \.vibegraph\/ are ignored by git/);
  assert.match(orientation(root, { envelope: { files: {}, entryPoints: [], threads: [] } }, []), /\nNot shared: the project's decisions under \.vibegraph\/ are ignored by git/);
});

test("ignoring only the generated folder leaves the decisions to be committed; committed, nothing is said", () => {
  writeFileSync(join(root, ".gitignore"), "node_modules/\n.vibegraph/knowledge/\n.vibegraph/models.json\n");
  const s = decisionSharing(root);
  assert.equal(s.ignored.length, 0);
  assert.match(sharingAdvice(s), /not committed yet: constraints\.json, software\/ \(1 file\)/);
  git("add", "-A");
  git("commit", "-q", "-m", "decisions");
  const done = decisionSharing(root);
  assert.equal(done.tracked.length, 2);
  assert.equal(sharingAdvice(done), null);
  assert.equal(setupState(root).steps.find((x) => x.id === "shared").status, "done");
});

// 2026-10-26 (field use: a plan made in the GUI lived on one machine and
// nothing said so): one file's standing, for the Plan panel and `plan init`.
test("the plan's own line: ignored names the rule, untracked asks for a commit, committed says nothing", async () => {
  const { fileSharing } = await import("../src/server/stated_files.ts");
  const { handlePlanMessage } = await import("../src/server/plan_server.ts");
  const repo = mkdtempSync(join(tmpdir(), "vg-plan-sharing-"));
  try {
    const g = (...args) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: repo, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
    g("init", "-q");
    writeFileSync(join(repo, ".gitignore"), ".vibegraph/\n");
    handlePlanMessage(repo, { type: "plan-op", payload: { ops: [{ op: "set-objective", text: "Operators see every forecast within a minute" }] } }, null, null);
    const ignored = handlePlanMessage(repo, { type: "plan-get" }, null, null).reply.sharing;
    assert.equal(ignored.level, "ignored");
    assert.match(ignored.text, /git ignores \.vibegraph\/plan\.json \(\.gitignore:1:\.vibegraph\/\), so the plan exists on this machine only/);
    writeFileSync(join(repo, ".gitignore"), ".vibegraph/knowledge/\n");
    assert.match(fileSharing(repo, ".vibegraph/plan.json", "the plan").text, /is not committed yet: commit it so the plan travels/);
    g("add", ".gitignore", ".vibegraph/plan.json");
    g("commit", "-q", "-m", "plan");
    assert.equal(handlePlanMessage(repo, { type: "plan-get" }, null, null).reply.sharing, undefined, "committed: nothing to say");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
