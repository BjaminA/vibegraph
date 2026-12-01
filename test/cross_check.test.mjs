// The cross-check task skill (2026-10-29, scripts/cli/claude-skills/
// vibegraph-cross-check/, from a field review's draft): a staging area for
// joins between lenses. The seven joins it started with are answered by the
// lenses now, so its script stages none and says where each one went; it is
// installed whole (SKILL.md, joins.md, the script) by `init --skill`.
//
//   npm run test:cross-check
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applySkills, skillsFromList } from "../scripts/cli/init.mjs";

const DIR = "scripts/cli/claude-skills/vibegraph-cross-check";
const tmp = mkdtempSync(join(tmpdir(), "vg-xc-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

test("the script stages no join, exits 0, and names where each retired join went", () => {
  const r = spawnSync(process.execPath, [join(DIR, "scripts", "cross_check.mjs"), "--root", tmp], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^# Cross-lens leads \(0 from 0 staged joins\)/);
  for (const j of ["J1", "J2", "J3", "J4", "J5", "J6", "J7"]) assert.match(r.stdout, new RegExp(`^- ${j}, `, "m"));
  const json = JSON.parse(spawnSync(process.execPath, [join(DIR, "scripts", "cross_check.mjs"), "--root", tmp, "--json"], { encoding: "utf8" }).stdout);
  assert.deepEqual(json.leads, []);
  assert.equal(json.retired.length, 7);
});

test("joins.md marks every join retired into a lens, with its false leads, and nothing project-specific", () => {
  const joins = readFileSync(join(DIR, "joins.md"), "utf8");
  for (const j of ["J1", "J2", "J3", "J4", "J5", "J6", "J7"]) assert.match(joins, new RegExp(`^\\| \\*\\*${j}\\*\\* \\|[^|]+\\|[^|]+\\|[^|]+\\|$`, "m"), `${j}: question, lens, false leads`);
  const all = [readFileSync(join(DIR, "SKILL.md"), "utf8"), joins, readFileSync(join(DIR, "scripts", "cross_check.mjs"), "utf8")].join("\n");
  assert.doesNotMatch(all, /@[a-z0-9-]+\/[a-z0-9-]+/i, "generic only: no package of any one project");
});

test("the skill's frontmatter carries every field a skill standard asks for", () => {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(DIR, "SKILL.md"), "utf8"))[1];
  for (const k of ["name: vibegraph-cross-check", "description: ", "disable-model-invocation: false", "user-invocable: true", "metadata:", "  tools: ", "  inputs: ", "  outputs: ", "  version: 1.0.0", "  last-updated: 2026-10-29"]) assert.ok(fm.includes(`\n${k}`) || fm.startsWith(k), `frontmatter: ${k}`);
  assert.match(fm, /^description: ".*\bwhen\b.*"$/im, "a when clause");
});

test("init --skill installs the folder whole, and the security and review skills point at it", () => {
  const r = applySkills({ names: skillsFromList("cross-check"), root: tmp, loc: { mode: "dev", repoRoot: process.cwd() } });
  assert.deepEqual(r.map((x) => `${x.name} ${x.state}`), ["vibegraph installed", "vibegraph-cross-check installed"]);
  const at = join(tmp, ".claude", "skills", "vibegraph-cross-check");
  for (const f of ["SKILL.md", "joins.md", "scripts/cross_check.mjs"]) assert.ok(existsSync(join(at, f)), f);
  assert.deepEqual(applySkills({ names: skillsFromList("cross-check"), root: tmp, loc: { mode: "dev", repoRoot: process.cwd() } }).map((x) => x.state), ["unchanged", "unchanged"]);
  for (const s of ["vibegraph-security", "vibegraph-review"]) assert.match(readFileSync(`scripts/cli/claude-skills/${s}/SKILL.md`, "utf8"), /`\/vibegraph-cross-check`/);
});
