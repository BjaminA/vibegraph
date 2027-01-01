// vg-readme Phase 1, `readme sync` end to end on test/fixtures/readme/readme_demo
// (two Python services, each with its own manifest; four stated rules, one an
// agent's). Every case works on a fresh copy.
//
//   npm run test:readme-sync
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runReadme, addMarkers } from "../scripts/cli/readme.mjs";
import { findBlock } from "../scripts/cli/readme_block.mjs";

const FIXTURE = new URL("./fixtures/readme/readme_demo/", import.meta.url).pathname;
const PERSON = "# Demo project\n\nThe team writes this part by hand.\n";
let base, n = 0;

before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-readme-"));
  process.env.VG_CACHE_DIR = join(base, "cache");
});
after(() => rmSync(base, { recursive: true, force: true }));

function copy({ markers = true } = {}) {
  const root = join(base, `p${++n}`);
  cpSync(FIXTURE, root, { recursive: true });
  if (markers) addMarkers(root);
  return root;
}
const read = (root, rel) => readFileSync(join(root, rel), "utf-8");
const sync = (root, ...flags) => runReadme(["sync", root, ...flags]);

test("no markers: nothing is written and the command says how to add them", () => {
  const root = copy({ markers: false });
  const r = sync(root);
  assert.equal(r.exitCode, 3);
  assert.match(r.text, /init --readme/);
  assert.equal(read(root, "CLAUDE.md"), PERSON);
  assert.ok(!existsSync(join(root, "services/billing/CLAUDE.md")));
});

test("init --readme adds one empty pair to the file the project has, once", () => {
  const root = copy({ markers: false });
  assert.equal(addMarkers(root).state, "updated");
  assert.equal(addMarkers(root).state, "unchanged");
  assert.ok(read(root, "CLAUDE.md").startsWith(PERSON));
  assert.equal(findBlock(read(root, "CLAUDE.md")).state, "found");
  assert.ok(!existsSync(join(root, "AGENTS.md")));
  const bare = join(base, `bare${++n}`);
  cpSync(FIXTURE, bare, { recursive: true });
  rmSync(join(bare, "CLAUDE.md"));
  assert.equal(addMarkers(bare).state, "created");
  assert.ok(existsSync(join(bare, "AGENTS.md")), "AGENTS.md when the project has neither");
});

test("sync writes the top-level block and one file per group folder, and touches nothing outside the markers", () => {
  const root = copy();
  const r = sync(root);
  assert.equal(r.exitCode, 0, r.text);
  const top = read(root, "CLAUDE.md");
  assert.ok(top.startsWith(`${PERSON}\n<!-- vibegraph:begin hash=`), "the person's text is byte-identical");
  const body = findBlock(top).body;
  assert.match(body, /\*\*c1\*\* \(files `services\/billing\/`\): Only `record_charge`/);
  assert.match(body, /`record_charge` at services\/billing\/store\.py\n/);
  assert.doesNotMatch(body, /\.(py|ts):\d/, "a file, never a line: lines go stale first (h035)");
  assert.match(body, /\*\*c2\*\*[^\n]*\n {2}- Where its words name code: `send_email` at services\/notify\/worker\.py\n/);
  assert.match(body, /Calls to those names not resolved statically: `mailer\.send_email` at services\/notify\/worker\.py \(dynamic\)\n/,
    "a call to the rule's name on a parameter is said, once, with the file it is written in");
  assert.ok(body.indexOf("**c2**") < body.indexOf("**c10**"), "c2 before c10");
  assert.match(body, /1 agent-stated rule waits for a person's review/);
  assert.ok(!body.includes("**c11**"), "an agent's unreviewed rule is not delivered as a rule");
  assert.match(body, /table `charges`: written only by services\/billing\/store\.py/);
  const billing = findBlock(read(root, "services/billing/CLAUDE.md")).body;
  assert.match(billing, /`services\/billing\/app\.py` `charge` \(route\/flask\): Take a payment and record it\./);
  assert.match(billing, /- c1: `record_charge` at services\/billing\/store\.py$/m);
  assert.match(billing, /`services\/billing\/app\.py`: \d+ dynamic/);
  assert.match(read(root, "services/notify/CLAUDE.md"), /`services\/notify\/worker\.py` `main` \(cli\)/);
});

test("a second sync changes no byte, and --check reads it current", () => {
  const root = copy();
  sync(root);
  const files = ["CLAUDE.md", "services/billing/CLAUDE.md", "services/notify/CLAUDE.md"];
  const first = files.map((f) => read(root, f));
  const r = sync(root);
  assert.equal(r.exitCode, 0);
  assert.match(r.text, /already current; nothing written/);
  assert.deepEqual(files.map((f) => read(root, f)), first);
  const c = sync(root, "--check");
  assert.equal(c.exitCode, 0, c.text);
  // two copies give the same bytes
  const other = copy();
  sync(other);
  assert.deepEqual(files.map((f) => read(other, f)), first);
});

test("an edit inside a block is refused without --force, and --force overwrites it", () => {
  const root = copy();
  sync(root);
  const p = join(root, "CLAUDE.md");
  const edited = read(root, "CLAUDE.md").replace("Charges are in pence, never floats.", "Charges are in pence.");
  writeFileSync(p, edited);
  const r = sync(root);
  assert.equal(r.exitCode, 2);
  assert.match(r.text, /edited by hand/);
  assert.match(r.text, /added: {3}- \*\*c10\*\* \(everywhere\): Charges are in pence, never floats\./);
  assert.equal(read(root, "CLAUDE.md"), edited, "nothing written");
  assert.equal(sync(root, "--check").exitCode, 2);
  assert.equal(sync(root, "--force").exitCode, 0);
  assert.equal(sync(root, "--check").exitCode, 0);
});

test("--check fails on a stale block and names what changed; an edit that moves nothing listed keeps it current", () => {
  const root = copy();
  sync(root);
  appendFileSync(join(root, "services/notify/worker.py"), "\n# a comment at the end moves nothing the block says\n");
  assert.equal(sync(root, "--check").exitCode, 0);
  const store = join(root, "services/billing/store.py");
  writeFileSync(store, `"""The one writer of charges."""\nimport sqlite3\n\n\n${readFileSync(store, "utf-8").split("\n").slice(2).join("\n")}`);
  assert.equal(sync(root, "--check").exitCode, 0, "a definition that moved down its own file is still where the block says");
  const before = read(root, "CLAUDE.md");
  renameSync(store, join(root, "services/billing/ledger.py"));
  const c = sync(root, "--check");
  assert.equal(c.exitCode, 1);
  assert.match(c.text, /CLAUDE\.md: stale/);
  assert.match(c.text, /removed: [^\n]*store\.py/);
  assert.match(c.text, /added: {3}[^\n]*ledger\.py/);
  assert.equal(read(root, "CLAUDE.md"), before, "--check writes nothing");
  assert.equal(sync(root).exitCode, 0);
  assert.equal(sync(root, "--check").exitCode, 0);
});

test("a group that goes away: its file is deleted, or emptied when it holds other text", () => {
  const root = copy();
  sync(root);
  rmSync(join(root, "services/notify/worker.py"));
  assert.equal(sync(root, "--check").exitCode, 1);
  sync(root);
  assert.ok(!existsSync(join(root, "services/notify/CLAUDE.md")), "a file of only the block is deleted");

  const root2 = copy();
  sync(root2);
  const nested = join(root2, "services/notify/CLAUDE.md");
  writeFileSync(nested, `# Notify notes\n\nKept by the team.\n\n${read(root2, "services/notify/CLAUDE.md")}`);
  rmSync(join(root2, "services/notify/worker.py"));
  sync(root2);
  const left = read(root2, "services/notify/CLAUDE.md");
  assert.ok(left.startsWith("# Notify notes\n\nKept by the team.\n\n"));
  assert.match(findBlock(left).body, /No architecture group sits in this folder now/);
  const again = sync(root2);
  assert.match(again.text, /already current/);
  assert.equal(read(root2, "services/notify/CLAUDE.md"), left);
});

test("a nested file without markers is never touched", () => {
  const root = copy();
  const own = "# Billing notes\n\nThe team's own.\n";
  writeFileSync(join(root, "services/billing/CLAUDE.md"), own);
  const r = sync(root);
  assert.match(r.text, /services\/billing\/CLAUDE\.md exists without vibegraph markers; left as it is/);
  assert.equal(read(root, "services/billing/CLAUDE.md"), own);
  assert.ok(!findBlock(read(root, "CLAUDE.md")).body.includes("details in `services/billing/CLAUDE.md`"), "the top-level file does not point to a file sync does not keep");
});

test("markers in both root files are refused", () => {
  const root = copy();
  writeFileSync(join(root, "AGENTS.md"), "<!-- vibegraph:begin -->\n<!-- vibegraph:end -->\n");
  const r = sync(root);
  assert.equal(r.exitCode, 2);
  assert.match(r.text, /both CLAUDE\.md and AGENTS\.md carry vibegraph markers/);
});

test("nested files take the top-level file's name", () => {
  const root = copy({ markers: false });
  rmSync(join(root, "CLAUDE.md"));
  addMarkers(root);
  assert.equal(sync(root).exitCode, 0);
  assert.ok(existsSync(join(root, "services/billing/AGENTS.md")));
  assert.ok(!existsSync(join(root, "services/billing/CLAUDE.md")));
});

test("--cap sets the most bytes a file may hold; none lifts it; a bad value is refused", () => {
  const root = copy();
  const small = sync(root, "--cap=1200");
  assert.equal(small.exitCode, 4, small.text);
  assert.match(findBlock(read(root, "CLAUDE.md")).body, /### Not included\n\n- Past this file.s cap of 1,200 bytes/);
  const whole = sync(root, "--cap=none");
  assert.equal(whole.exitCode, 0, whole.text);
  assert.ok(!findBlock(read(root, "CLAUDE.md")).body.includes("Not included"));
  assert.equal(sync(root, "--check", "--cap=none").exitCode, 0, "current under the cap it was written with");
  assert.equal(sync(root, "--check").exitCode, 1, "stale under another cap");
  assert.equal(sync(root, "--cap=lots").exitCode, 2);
  assert.equal(sync(root, "--cap=0").exitCode, 2);
});

test("the header names the stated rules only when there are some", () => {
  const ruled = copy();
  sync(ruled);
  assert.match(findBlock(read(ruled, "CLAUDE.md")).body, /from the code and the stated rules/);
  const bare = copy();
  rmSync(join(bare, ".vibegraph", "constraints.json"));
  assert.equal(sync(bare).exitCode, 0);
  const body = findBlock(read(bare, "CLAUDE.md")).body;
  assert.match(body, /from the code alone: no rules are stated/);
  assert.ok(!body.includes("### Stated rules"));
});
