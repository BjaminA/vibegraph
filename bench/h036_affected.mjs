// h036: does `affected` name the tests a Godot pull request changed?
//   node --experimental-strip-types --no-warnings bench/h036_affected.mjs <clone> <pr>:<merge sha> ...
// Prints counts only, one row per pull request, then the pooled numbers. The
// measure and what counts as a failure are in bench/hypotheses/h036-*.md.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { affectedTests } from "../src/shared/test_reach.ts";

const [repo, ...prs] = process.argv.slice(2);
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf-8", maxBuffer: 1 << 28 });
const UNIT = /^tests\/unit\/test_[^/]*\.gd$/, SMOKE = /^(tests\/smoke\/[^/]+)\.(gd|tscn)$/;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const rows = [];
for (const pr of prs) {
  const [id, sha] = pr.split(":");
  const dir = mkdtempSync(join(tmpdir(), "h036-"));
  try {
    execFileSync("bash", ["-c", 'git -C "$1" archive "$2" | tar -x -C "$3"', "_", repo, sha, dir]);
    const changed = git("diff", "--name-only", "--no-renames", `${sha}^1`, sha).split("\n").filter((f) => /\.(gd|tscn)$/.test(f) && !f.startsWith("_archive/"));
    const { envelope: env, parseErrors } = buildPolyglotEnvelope(dir, { skipSystem: true });
    if (Object.keys(parseErrors).length) console.error(id, parseErrors);
    const there = new Set(Object.keys(env.files));
    const testOf = (f) => { if (UNIT.test(f)) return f; const m = SMOKE.exec(f); return m && (there.has(`${m[1]}.tscn`) || !there.has(f)) ? `${m[1]}.tscn` : null; };
    const all = [...there].filter((f) => testOf(f) === f);
    const given = changed.filter((f) => !testOf(f));
    const truth = new Set(changed.map(testOf).filter((f) => f && there.has(f)));
    const files = (ts) => new Set(ts.map((t) => testOf(t.file)).filter(Boolean));
    const named = files(affectedTests(env.threads, env.entryPoints, given, env.files));
    const calls = files(affectedTests(env.threads, env.entryPoints, given));
    const direct = new Set(Object.entries(env.files).filter(([, ir]) => ir.nodes.some((n) => given.includes(n.aliasTarget))).map(([f]) => testOf(f)).filter(Boolean));
    const hit = (s) => [...truth].filter((f) => s.has(f)).length;
    const missed = [...truth].filter((f) => !named.has(f));
    rows.push({ id, given: given.length, tests: all.length, truth: truth.size, named: named.size, found: hit(named), calls: calls.size, foundCalls: hit(calls), direct: direct.size, foundDirect: hit(direct), missed });
    const r = rows.at(-1);
    console.log(`#${id}\tgiven ${r.given}\ttests ${r.tests}\ttruth ${r.truth}\tnamed ${r.named} (${Math.round((100 * r.named) / r.tests)} %)\tfound ${r.found}\textra ${r.named - r.found}\t| calls ${r.calls}, found ${r.foundCalls}\t| one step ${r.direct}, found ${r.foundDirect}${process.env.SHOW_MISSED && missed.length ? `\n   missed: ${missed.join(", ")}\n   given: ${given.join(", ")}` : ""}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
const pct = (a, b) => `${a}/${b} = ${((100 * a) / b).toFixed(1)} %`;
console.log(`found: ${pct(sum("found"), sum("truth"))}; calls alone ${pct(sum("foundCalls"), sum("truth"))}; one step ${pct(sum("foundDirect"), sum("truth"))}`);
console.log(`share of all test files named, median: ${(100 * median(rows.map((r) => r.named / r.tests))).toFixed(1)} %; calls ${(100 * median(rows.map((r) => r.calls / r.tests))).toFixed(1)} %; one step ${(100 * median(rows.map((r) => r.direct / r.tests))).toFixed(1)} %`);
console.log(`extra, median: ${median(rows.map((r) => r.named - r.found))}; total ${sum("named") - sum("found")}`);
