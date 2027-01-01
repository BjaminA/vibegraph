// THE ORIGINAL 1B RESULT AND THE CORRECTED BASELINE.
// The files of the original run stay as they were, byte for byte. The
// comparison says what the two saved reports say, counted here on its own from
// the reports, and the links it lists are in the parsed projects. The public
// copy of this repository, where a label is taken out of some comments, gives
// the same answers.
//
//   npm run test:arch-candidates
import "./helpers/private_tmp.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ORIGINAL, ORIGINAL_FILES, buildCompare, readCompare, renderCompare } from "../bench/arch/compare1b.mjs";
import { REPO, parseProject, withCopy } from "../bench/arch/pipeline.mjs";
import { METHOD_FILES, protocolProblems, readProtocol } from "../bench/arch/protocol1b.mjs";

// ── the public copy (its tests are at the end) ──────────────────────────────
const EXPORT = "scripts/export-public.sh", REDACT = "scripts/export-public-redact.mjs", COMPARE = "bench/arch/compare1b.mjs";
const NOT_HERE = "the export scripts are internal, and this copy does not have them";
const skip = [EXPORT, REDACT].every((f) => existsSync(join(REPO, f))) ? false : NOT_HERE;

/** The files the export carries, by its own two rules. */
function exported() {
  const script = read(EXPORT);
  const keep = /^KEEP=\(([^)]*)\)/m.exec(script)[1].trim().split(/\s+/), exclude = new RegExp(/^EXCLUDE='(.+)'$/m.exec(script)[1]);
  const r = spawnSync("git", ["ls-files", "-z", ...keep], { cwd: REPO, encoding: "utf-8", maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr);
  const files = r.stdout.split("\0").filter((f) => f && !exclude.test(f) && existsSync(join(REPO, f)));
  assert.ok(files.length > 1000 && files.includes(COMPARE) && !files.includes(REDACT));
  return files;
}

/** A copy of `files` as the export writes them: copied, changed by `edit` when
 *  given, cut where the script cuts the README, then put through its redaction. */
function publish(t, files, edit) {
  const dest = mkdtempSync(join(tmpdir(), "public-copy-"));
  t.after(() => rmSync(dest, { recursive: true, force: true }));
  for (const f of files) { mkdirSync(join(dest, dirname(f)), { recursive: true }); cpSync(join(REPO, f), join(dest, f)); }
  edit?.(dest);
  const readme = join(dest, "README.md");
  if (existsSync(readme)) writeFileSync(readme, readFileSync(readme, "utf-8").split(JSON.parse(/^marker = (".+")$/m.exec(read(EXPORT))[1]))[0]);
  const r = spawnSync(process.execPath, [join(REPO, REDACT), dest], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  return dest;
}

/** What the programs need and the export does not carry. */
const linkInstalled = (dest) => { for (const d of ["node_modules", ".pydeps"]) if (existsSync(join(REPO, d))) symlinkSync(join(REPO, d), join(dest, d)); };

/** `node ...args` in the copy. A test runner started inside a test reports to
 *  the outer one unless the mark it reads is taken away. */
function runIn(dest, ...args) {
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  return spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", ...args], { cwd: dest, encoding: "utf-8", env });
}
const sha = (x) => createHash("sha256").update(x).digest("hex");
const methodHashIn = (dest) => sha([...METHOD_FILES].sort().map((f) => `${f}\t${sha(readFileSync(join(dest, f)))}\n`).join(""));
// ────────────────────────────────────────────────────────────────────────────

const read = (rel) => readFileSync(join(REPO, rel), "utf-8");
const json = (rel) => JSON.parse(read(rel));
const original = json(`${ORIGINAL}/1b-partition.json`), corrected = json("bench/results/arch/1b-partition.json");
const saved = json("bench/results/arch/1b-corrected.json");
const missedBy = (report) => report.sets.heldOut.methods.simple.wrong.filter((p) => p.label === "must-link");

test("the original 1B run is kept byte for byte", () => {
  // written out here as well, so changing the constant alone does not pass
  const hashes = {
    "1b-partition.json": "af72195e8499d58926f856d01d10ab77f63bd02b058f53cdd149713b430cae84",
    "1b-partition.md": "0747a0745070c1f1a3c0501c1a429e1d5f9d3bc1826402aa6c0d6bc7f5ae4419",
    "1b-timing.json": "57136fa3bb4a2282a61d6ddb054ebaf83d61103aec8ac9848e355e641b974fce",
  };
  assert.deepEqual(ORIGINAL_FILES, hashes);
  assert.deepEqual(readdirSync(join(REPO, ORIGINAL)).sort(), Object.keys(hashes));
  for (const [name, want] of Object.entries(hashes)) assert.equal(createHash("sha256").update(readFileSync(join(REPO, ORIGINAL, name))).digest("hex"), want, name);
  const { precision, recall } = original.sets.heldOut.methods.simple.both;
  assert.deepEqual([precision.numerator, precision.denominator, recall.numerator, recall.denominator], [46, 47, 46, 70]);
});

test("the saved comparison is what the two saved reports give, and nothing but the parser differs", () => {
  const input = readCompare(), now = buildCompare(input);
  assert.equal(read("bench/results/arch/1b-corrected.json"), `${JSON.stringify(now, null, 1)}\n`);
  assert.equal(read("bench/results/arch/1b-corrected.md"), renderCompare(now));
  assert.deepEqual(protocolProblems(readProtocol()), []);
  for (const k of ["method", "heldOut"]) assert.equal(saved.runs.original[k], saved.runs.corrected[k], k);
  assert.equal(saved.runs.corrected.heldOut, readProtocol().freeze.heldOut.sha256);
  assert.deepEqual(original.parameters, corrected.parameters);
  assert.equal(saved.firstBaseline.moved, false);
});

test("its counts are the counts of the two reports", () => {
  const right = (s) => s.correctLinks + s.correctSeparations;
  for (const [set, methods] of Object.entries(saved.scores)) for (const [m, runs] of Object.entries(methods)) for (const [run, report] of [["original", original], ["corrected", corrected]]) {
    const s = report.sets[set].methods[m].both;
    assert.deepEqual(runs[run], { precision: s.precision, recall: s.recall, right: right(s), pairs: s.mustLink + s.mustSeparate }, `${set} ${m} ${run}`);
  }
  const before = missedBy(original).map((p) => p.id), after = missedBy(corrected).map((p) => p.id), m = saved.heldOutMissed;
  assert.equal(before.length, 24);
  assert.deepEqual(m.pairs.map((p) => p.id), before);
  assert.deepEqual(m.pairs.filter((p) => p.is !== "together").map((p) => p.id), before.filter((id) => after.includes(id)));
  assert.deepEqual([m.count, m.recovered, m.stillMissed, m.newlyMissed], [24, before.filter((id) => !after.includes(id)).length, before.filter((id) => after.includes(id)).length, after.filter((id) => !before.includes(id)).length]);
  assert.equal(m.netLinksFound, m.recovered - m.newlyMissed);
  // each case's own record holds what became of every pair, right or wrong
  const placed = (report, method, id) => report.cases.flatMap((c) => Object.values(c.methods[method].logical).flatMap((s) => s.outcomes ?? [])).find((o) => o.id === id)?.placed;
  assert.ok(saved.better.length && saved.worse.length);
  for (const p of [...m.pairs.map((x) => ({ ...x, method: "simple" })), ...saved.better, ...saved.worse]) {
    assert.equal(p.was, placed(original, p.method, p.id), `${p.id} then`);
    assert.equal(p.is, placed(corrected, p.method, p.id), `${p.id} now`);
  }
  // none is left out: a pair is on a list when, and only when, it turned
  for (const set of ["core", "development", "heldOut"]) for (const method of ["clusters", "simple", "leiden"]) {
    const ids = (report) => new Set(report.sets[set].methods[method].wrong.map((p) => p.id));
    const a = ids(original), b = ids(corrected), listed = (list) => list.filter((p) => p.set === set && p.method === method).map((p) => p.id);
    assert.deepEqual(listed(saved.better), [...a].filter((id) => !b.has(id)));
    assert.deepEqual(listed(saved.worse), [...b].filter((id) => !a.has(id)));
  }
});

test("each link it lists is in the parsed project, from a line above the definition", () => {
  const cases = new Map(json("bench/arch/holdout.v1.json").cases.map((c) => [c.id, c.root]));
  assert.deepEqual(saved.edges.map((p) => p.project), [...cases.keys()]);
  const withLinks = saved.edges.filter((p) => p.edges.length);
  assert.ok(withLinks.length);
  for (const p of withLinks) withCopy(cases.get(p.project), (root) => {
    const { files } = parseProject(root).envelope;
    for (const e of p.edges) {
      const { nodes, edges } = files[e.file], at = new Map(nodes.map((n) => [n.id, n]));
      assert.ok(e.line < e.targetLine);
      assert.ok(edges.some((x) => x.type === "reference" && !x.targetFile && at.get(x.source).line === e.line && at.get(x.target).line === e.targetLine && at.get(x.target).name === e.target), `${e.file}:${e.line} -> ${e.target}`);
    }
  });
});

test("the comparison holds in the public copy, which says its method hash was taken again", { skip }, async (t) => {
  const dest = publish(t, exported()), was = saved.runs.original.method, now = methodHashIn(dest);
  assert.notEqual(now, was, "the redaction touches no method file any more, so this test shows nothing");
  const at = (f) => readFileSync(join(dest, f), "utf-8"), written = () => ["json", "md"].map((x) => at(`bench/results/arch/1b-corrected.${x}`));
  const [data, page] = written();

  // no name the export refuses, and not the old hash, in any file or path
  const { FORBIDDEN } = await import(new URL(`../${REDACT}`, import.meta.url));
  const names = readdirSync(dest, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(dest.length + 1));
  assert.ok(names.length > 1000);
  const bad = names.filter((f) => {
    const bytes = readFileSync(join(dest, f)), text = bytes.includes(0) ? "" : bytes.toString("utf-8");
    return FORBIDDEN.test(f) || FORBIDDEN.test(text) || text.includes(was.slice(0, 16));
  });
  assert.deepEqual(bad, []);

  linkInstalled(dest);
  const check = runIn(dest, COMPARE, "--check");
  assert.equal(check.status, 0, `${check.stdout}${check.stderr}`);
  const write = runIn(dest, COMPARE);
  assert.equal(write.status, 0, write.stderr);
  assert.deepEqual(written(), [data, page], "written again there, the two files are the same");
  // this suite itself, there: the same cases pass, and the ones about the export say why they are left out
  const suite = runIn(dest, "--test", "test/arch_corrected_baseline.test.mjs");
  assert.equal(suite.status, 0, suite.stdout);
  assert.ok(suite.stdout.includes(NOT_HERE), suite.stdout);

  // what the copy says was taken again is what the redaction touched, and that is comments only
  const touched = METHOD_FILES.filter((f) => read(f) !== at(f)).sort(), copy = JSON.parse(data);
  for (const f of touched) {
    const here = read(f).split("\n"), there = at(f).split("\n");
    assert.equal(here.length, there.length, f);
    here.forEach((line, i) => assert.ok(line === there[i] || (line.startsWith("//") && there[i].startsWith("//")), `${f}:${i + 1} is code`));
  }
  const { methodTakenAgain, ...runs } = copy.runs;
  assert.deepEqual([runs.original.method, runs.corrected.method, methodTakenAgain.files], [now, now, touched]);
  assert.ok(page.includes(`| Method hash | \`${now.slice(0, 16)}\` | \`${now.slice(0, 16)}\` |`));
  assert.match(page, /The method hash was taken again after that/);
  for (const f of touched) assert.ok(page.includes(`\`${f}\``), f);
  assert.deepEqual({ ...copy, runs: { ...runs, original: saved.runs.original, corrected: saved.runs.corrected } }, saved, "nothing else of the comparison moved");

  // a change made in the copy itself is refused there
  writeFileSync(join(dest, METHOD_FILES[0]), `${at(METHOD_FILES[0])}export const LATER = 1;\n`);
  const later = runIn(dest, COMPARE, "--check");
  assert.equal(later.status, 2, later.stdout);
  assert.match(later.stderr, /the method hash changed between the two runs/);
});

test("a method file changed after the freeze still fails in the public copy", { skip }, (t) => {
  const needed = exported().filter((f) => /^(bench\/arch|bench\/results\/arch|src|scripts|schemas|test\/fixtures\/arch)\/|^package\.json$/.test(f));
  // the protocol declares later changes to the first file, so only the comparison can see one more; it declares none to the second
  for (const [file, says] of [["src/server/arch_candidates.ts", /the method hash changed between the two runs/], ["bench/arch/leiden.mjs", /method: bench\/arch\/leiden\.mjs changed since the freeze/]]) {
    const dest = publish(t, needed, (root) => writeFileSync(join(root, file), `${read(file)}export const LATER = 1;\n`));
    linkInstalled(dest);
    const r = runIn(dest, COMPARE, "--check");
    assert.equal(r.status, 2, `${file}: ${r.stdout}`);
    assert.match(r.stderr, says);
    assert.ok(readFileSync(join(dest, COMPARE), "utf-8").includes(saved.runs.original.method), "the pin is left as it was");
  }
});
