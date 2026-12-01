#!/usr/bin/env node
// Tag a release that `npm install git+ssh://…#v<version>` can install
// (2026-10-28, the package went private: INSTALL.md route A).
//
// npm installs a git dependency from the repository's ROOT, and this repo's
// root is the app, not the package. So a release is a commit on a `release`
// branch whose tree is exactly the packed package (what `npm pack` ships:
// dist/, vendor/, package.json, README, INSTALL, LICENSE), tagged
// `v<version>`. A git install then needs no build and no dev dependencies, and
// a tag never moves, so an install pins exactly what was released.
//
//   node scripts/release.mjs [--repo <checkout>] [--package <dir>] [--no-build] [--push] [--remote origin]
//
//   --repo     the checkout the branch and tag are written in (default: the
//              exported snapshot, ../vibegraph-public)
//   --package  the package to release (default: <repo>/packages/knowledge)
//   --no-build pack what is already built
//   --push     push the branch and the tag (otherwise they stay local)
//
// The working tree is never touched: the commit is made with git plumbing in
// a throwaway index. Publishing to GitHub Packages (INSTALL.md route B) stays
// a separate, person's step; the script prints the command.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HERE = dirname(fileURLToPath(import.meta.url));
const BRANCH = "release";

export function release(opts) {
  const repo = resolve(opts.repo ?? join(HERE, "..", "..", "vibegraph-public"));
  const pkgDir = resolve(opts.package ?? join(repo, "packages", "knowledge"));
  const remote = opts.remote ?? "origin";
  const git = (args, extra = {}) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], ...extra }).trim();

  if (!existsSync(join(repo, ".git"))) throw new Error(`${repo} is not a git checkout`);
  const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf-8"));
  const { name, version } = manifest;
  if (!/^@[a-z0-9-]+\//.test(name ?? "")) throw new Error(`${name}: a release is of the scoped package, not ${name}`);
  if (manifest.publishConfig?.access !== "public") throw new Error(`${name}: publishConfig.access must be "public" (open source since 2026-12-01)`);
  if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version ?? "")) throw new Error(`${name}: version ${version} is not x.y.z`);
  const tag = `v${version}`;
  if (spawnSync("git", ["-C", repo, "rev-parse", "-q", "--verify", `refs/tags/${tag}`]).status === 0) throw new Error(`${tag} is already tagged here: bump the version first`);
  if (opts.push && git(["ls-remote", "--tags", remote, `refs/tags/${tag}`])) throw new Error(`${tag} is already on ${remote}: bump the version first`);

  // build (and check the files a working release needs), unless told it is built
  if (!opts.noBuild) execFileSync(process.execPath, [join(pkgDir, "prepublish.mjs")], { cwd: pkgDir, stdio: "inherit" });

  const tmp = mkdtempSync(join(tmpdir(), "vg-release-"));
  try {
    // exactly what npm ships: pack, then unpack
    const packed = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", tmp], { cwd: pkgDir, encoding: "utf-8", stdio: ["ignore", "pipe", "inherit"] }))[0];
    execFileSync("tar", ["-xzf", join(tmp, packed.filename), "-C", tmp]);
    const tree = join(tmp, "package");
    // a throwaway index: the checkout's own index and working tree stay as they are
    const env = { ...process.env, GIT_INDEX_FILE: join(tmp, "index") };
    // -f: what npm packed is the release, whatever a global or repo ignore says
    execFileSync("git", ["--git-dir", join(repo, ".git"), "--work-tree", tree, "add", "-A", "-f", "."], { env, stdio: "ignore" });
    const treeSha = execFileSync("git", ["--git-dir", join(repo, ".git"), "write-tree"], { env, encoding: "utf-8" }).trim();
    const parent = spawnSync("git", ["-C", repo, "rev-parse", "-q", "--verify", `refs/heads/${BRANCH}`], { encoding: "utf-8" }).stdout.trim();
    const commit = git(["commit-tree", treeSha, ...(parent ? ["-p", parent] : []), "-m", `${name} ${version}`]);
    git(["update-ref", `refs/heads/${BRANCH}`, commit, ...(parent ? [parent] : [])]);
    git(["tag", "-a", tag, "-m", `${name} ${version}`, commit]);
    if (opts.push) execFileSync("git", ["-C", repo, "push", remote, `refs/heads/${BRANCH}`, `refs/tags/${tag}`], { stdio: "inherit" });
    return { name, version, tag, commit, files: packed.files.length, pushed: !!opts.push, repo, pkgDir };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { values } = parseArgs({ options: {
    repo: { type: "string" }, package: { type: "string" }, "no-build": { type: "boolean" },
    push: { type: "boolean" }, remote: { type: "string" },
  } });
  try {
    const r = release({ repo: values.repo, package: values.package, noBuild: values["no-build"], push: values.push, remote: values.remote });
    process.stdout.write(`${r.tag}: ${r.name} ${r.version}, ${r.files} files, commit ${r.commit.slice(0, 12)} on ${BRANCH}${r.pushed ? ", pushed" : " (local: re-run with --push to publish the tag)"}\n`
      + `install: npm install -g "git+https://github.com/BjaminA/vibegraph.git#${r.tag}"\n`
      + `GitHub Packages (a person's step, token with write:packages in ~/.npmrc): cd ${r.pkgDir} && npm publish\n`);
  } catch (e) {
    process.stderr.write(`release: ${e.message}\n`);
    process.exit(1);
  }
}
