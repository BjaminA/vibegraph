// The release script (scripts/release.mjs, 2026-10-28): a tag a git install
// can pin. Pinned on a throwaway repo and package: the tag's tree is exactly
// what `npm pack` ships; the checkout's index and working tree are untouched;
// a tag is never made twice; an unscoped or restricted package is refused;
// and `npm install git+file://…#v<version>` installs it and runs its bin.
//
//   npm run test:release
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { release } from "../scripts/release.mjs";

let tmp, repo, pkg;
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf-8" }).trim();
const manifest = (over = {}) => writeFileSync(join(pkg, "package.json"), JSON.stringify({
  name: "@demo/tool", version: "1.2.3", type: "module", bin: { tool: "cli.mjs" }, files: ["cli.mjs"],
  publishConfig: { registry: "https://registry.npmjs.org", access: "public" }, ...over,
}, null, 2));

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-release-test-"));
  repo = join(tmp, "repo");
  pkg = join(repo, "pkg");
  mkdirSync(pkg, { recursive: true });
  manifest();
  writeFileSync(join(pkg, "cli.mjs"), "#!/usr/bin/env node\nconsole.log(\"tool works\");\n");
  writeFileSync(join(pkg, "notes.txt"), "not in files: never released\n");
  execFileSync("git", ["init", "-q", repo]);
  git("-c", "user.email=t@example.com", "-c", "user.name=t", "add", ".");
  git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "the app");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "t");
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("the tag holds exactly what npm packs, and the checkout is untouched", () => {
  const head = git("rev-parse", "HEAD");
  const r = release({ repo, package: pkg, noBuild: true });
  assert.equal(r.tag, "v1.2.3");
  assert.deepEqual(git("ls-tree", "-r", "--name-only", "v1.2.3").split("\n").sort(), ["cli.mjs", "package.json"]);
  assert.equal(git("rev-parse", "release"), r.commit);
  assert.equal(git("rev-parse", "HEAD"), head, "HEAD does not move");
  assert.equal(git("status", "--porcelain"), "", "nothing staged or changed");
});

test("a tag is made once; a new version follows the last release", () => {
  assert.throws(() => release({ repo, package: pkg, noBuild: true }), /v1\.2\.3 is already tagged here/);
  manifest({ version: "1.2.4" });
  const r = release({ repo, package: pkg, noBuild: true });
  assert.equal(git("rev-parse", `${r.commit}^`), git("rev-parse", "v1.2.3^{commit}"));
});

test("only the scoped, public package is released", () => {
  manifest({ name: "tool", version: "9.0.0" });
  assert.throws(() => release({ repo, package: pkg, noBuild: true }), /scoped package/);
  manifest({ version: "9.0.0", publishConfig: { access: "restricted" } });
  assert.throws(() => release({ repo, package: pkg, noBuild: true }), /must be "public"/);
  manifest({ version: "1.2.4" });
});

test("a git install of the tag needs no build and runs the command", () => {
  const prefix = join(tmp, "install");
  mkdirSync(prefix);
  execFileSync("npm", ["install", "--prefix", prefix, "--no-audit", "--no-fund", `git+file://${repo}#v1.2.3`], { stdio: "pipe" });
  const out = execFileSync(join(prefix, "node_modules", ".bin", "tool"), { encoding: "utf-8" });
  assert.equal(out.trim(), "tool works");
});
