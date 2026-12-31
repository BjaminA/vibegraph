#!/usr/bin/env node
// The architecture grouping benchmark. Offline, no model call.
//
//   npm run bench:arch                       report and timings, written to bench/results/arch
//   npm run bench:arch -- --no-timing        the report alone
//   npm run bench:arch -- --out DIR          write somewhere else
//   npm run bench:arch:check                 rebuild the report, compare, write nothing
//
// Exit: 0 written or unchanged; 1 the report differs from the saved one; 2 error.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadAnswers } from "./answers.mjs";
import { REPO } from "./pipeline.mjs";
import { renderReport } from "./render.mjs";
import { buildReport } from "./report.mjs";
import { DEFINITIONS, environment, measure, timingLines } from "./timing.mjs";

const ANSWERS = join(REPO, "bench/arch/answers.v1.json");
const SAVED = join(REPO, "bench/results/arch");

export const filesOf = (report) => ({ "1a-baseline.json": `${JSON.stringify(report, null, 1)}\n`, "1a-baseline.md": renderReport(report) });

/** The lines that differ, in place, at most `max` of them. */
export function lineDiff(saved, now, max = 40) {
  const a = saved.split("\n"), b = now.split("\n");
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const lines = [
    ...a.slice(start, a.length - end).map((l, i) => `  ${start + i + 1} saved  - ${l}`),
    ...b.slice(start, b.length - end).map((l, i) => `  ${start + i + 1} now    + ${l}`),
  ];
  return lines.length > max ? [...lines.slice(0, max), `  … ${lines.length - max} more line(s)`] : lines;
}

function check(files) {
  const said = [];
  for (const [name, text] of Object.entries(files)) {
    const path = join(SAVED, name);
    if (!existsSync(path)) { said.push(`${name}: not saved yet`); continue; }
    const diff = lineDiff(readFileSync(path, "utf-8"), text);
    if (diff.length) said.push(`${name} differs from the saved baseline:`, ...diff);
  }
  if (!said.length) { console.log("the rebuilt report equals the saved baseline, byte for byte"); return 0; }
  console.log(said.join("\n"));
  console.log("\nA grouping, a fixture or the answer key changed. If that was meant, run: npm run bench:arch");
  return 1;
}

function main(argv) {
  const { values } = parseArgs({ args: argv, options: { check: { type: "boolean" }, "no-timing": { type: "boolean" }, out: { type: "string" } }, strict: true, allowPositionals: false });
  if (values.check && (values.out || values["no-timing"])) throw new Error("--check writes nothing and times nothing: it takes no other flag");
  if (values.out !== undefined && !values.out.trim()) throw new Error("--out needs a folder");
  // the pipeline's own switches: one left in a shell would change what is read
  for (const k of ["VG_IGNORE", "VG_NO_GITIGNORE", "VG_TEST_THREADS", "VG_SPAWN_PIPELINE"]) delete process.env[k];
  const cases = loadAnswers(ANSWERS);
  // read before anything is written, so this run's own output is not "dirty"
  const env = values.check || values["no-timing"] ? null : environment();
  const report = buildReport(cases);
  const files = filesOf(report);
  if (values.check) return check(files);

  const dir = values.out ? resolve(values.out) : SAVED;
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  if (env) {
    const timing = {
      format: "vibegraph.arch-bench-timing", version: 1, unit: "ms",
      invocation: ["node --experimental-strip-types --no-warnings bench/arch/run.mjs", ...argv].join(" "),
      ...env, definitions: DEFINITIONS,
      // the held-out variant is the same program: timing it again says nothing
      cases: measure(cases.filter((c) => c.set !== "held-out"), (s) => process.stderr.write(`${s}\n`)),
    };
    writeFileSync(join(dir, "1a-timing.json"), `${JSON.stringify(timing, null, 1)}\n`);
    console.log(timingLines(timing).join("\n"));
  }
  console.log(`written: ${dir}`);
  return 0;
}

try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
  process.stderr.write(`bench:arch: ${e.message}\n`);
  process.exitCode = 2;
}
