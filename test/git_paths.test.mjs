// Git deltas in a monorepo (2026-10-23, from a field review): git prints
// paths from the repository root, VibeGraph keys files from the project root,
// which may be a folder inside it. `affected --uncommitted` read every changed
// file as "not parsed", and the post-edit hook chose its files from the same
// delta. Pinned: the working-tree delta and a commit's delta come back
// relative to the project, files outside it are counted and left out, and
// `affected` maps a changed file in the folder to the threads that walk it.
//
//   npm run test:git-paths
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workingTreeDelta } from "../scripts/cli/check.mjs";
import { gitDelta } from "../scripts/quality_check.mjs";
import { runAffected } from "../scripts/cli/affected.mjs";
import { reRoot } from "../scripts/git_paths.mjs";

const repo = mkdtempSync(join(tmpdir(), "vg-gitpaths-"));
after(() => rmSync(repo, { recursive: true, force: true }));
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
const proj = join(repo, "services", "orders");
mkdirSync(join(proj, "app"), { recursive: true });
mkdirSync(join(repo, "services", "billing"), { recursive: true });
writeFileSync(join(proj, "app", "store.py"), "def save(row):\n    return row\n");
writeFileSync(join(proj, "app", "main.py"), "from app.store import save\n\n\ndef main():\n    save({})\n\n\nif __name__ == \"__main__\":\n    main()\n");
writeFileSync(join(repo, "services", "billing", "bill.py"), "def bill():\n    return 1\n");
git("init", "-q");
git("-c", "user.email=t@example.com", "-c", "user.name=t", "add", "-A");
git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "-m", "first");

test("a path outside the project folder is not the project's; one inside comes back relative to it", () => {
  assert.equal(reRoot("services/orders/app/store.py", "services/orders/"), "app/store.py");
  assert.equal(reRoot("services/billing/bill.py", "services/orders/"), null);
  assert.equal(reRoot("app/store.py", ""), "app/store.py");
});

test("the working tree's delta and a commit's delta are keyed from the project root", () => {
  appendFileSync(join(proj, "app", "store.py"), "\n\ndef load():\n    return None\n");
  appendFileSync(join(repo, "services", "billing", "bill.py"), "\n# note\n");
  writeFileSync(join(proj, "app", "new.py"), "X = 1\n");
  const d = workingTreeDelta(proj);
  assert.deepEqual(d.entries.map((e) => e.file).sort(), ["app/new.py", "app/store.py"]);
  assert.equal(d.outside, 1);
  // from the top, nothing is re-rooted
  assert.deepEqual(workingTreeDelta(repo).entries.map((e) => e.file).sort(), ["services/billing/bill.py", "services/orders/app/new.py", "services/orders/app/store.py"]);
  git("-c", "user.email=t@example.com", "-c", "user.name=t", "add", "-A");
  git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "-m", "second");
  const c = gitDelta("HEAD", proj);
  assert.deepEqual(c.entries.map((e) => e.file).sort(), ["app/new.py", "app/store.py"]);
  assert.equal(c.outside, 1);
});

test("`affected --uncommitted` in a folder of the repository maps the change to the threads that walk it", () => {
  appendFileSync(join(proj, "app", "store.py"), "\n\ndef purge():\n    return 0\n");
  appendFileSync(join(repo, "services", "billing", "bill.py"), "\n# again\n");
  const r = runAffected({ root: proj, uncommitted: true });
  assert.deepEqual(r.changed, ["app/store.py"]);
  assert.deepEqual(r.notParsed, []);
  assert.ok(r.threads.some((t) => t.via.includes("app/store.py")), JSON.stringify(r.threads));
  assert.match(r.notes.join("\n"), /1 changed file outside this project's folder of the repository is not this project's/);
});
