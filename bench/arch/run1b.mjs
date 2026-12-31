#!/usr/bin/env node
// The 1B benchmark: candidate components against the existing clusters.
// Offline, no model call.
//
//   npm run bench:arch:1b                      report and timings, written to bench/results/arch
//   npm run bench:arch:1b -- --no-timing       the report alone, with the saved cost
//   npm run bench:arch:1b -- --open-holdout    score the held-out set too. Refused before the freeze
//   npm run bench:arch:1b -- --out DIR         write somewhere else
//   npm run bench:arch:1b:check                rebuild the report, compare, write nothing
//
// Exit: 0 written or unchanged; 1 the report differs from the saved one; 2 error.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadAnswers } from "./answers.mjs";
import { REPO } from "./pipeline.mjs";
import { HELD_OUT, protocolProblems, readProtocol } from "./protocol1b.mjs";
import { renderReport1b } from "./render1b.mjs";
import { buildReport1b } from "./report1b.mjs";
import { costOf, measure1b, timingLines1b } from "./timing1b.mjs";

const SAVED = join(REPO, "bench/results/arch");
const TIMING = "1b-timing.json";
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf-8")) : null);

/** The held-out cases, only once both the method and the set are frozen and unchanged. */
function openHeldOut() {
  if (!existsSync(join(REPO, HELD_OUT))) throw new Error(`${HELD_OUT} is missing`);
  const protocol = readProtocol();
  if (!protocol?.freeze?.method || !protocol.freeze.heldOut) throw new Error("the method is not frozen: run bench/arch/freeze1b.mjs before the held-out set is opened");
  const problems = protocolProblems(protocol);
  if (problems.length) throw new Error(`what would be scored is not what was frozen:\n  ${problems.join("\n  ")}`);
  return loadAnswers(join(REPO, HELD_OUT));
}

function firstDifference(saved, now) {
  const a = saved.split("\n"), b = now.split("\n");
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < 20; i++) if (a[i] !== b[i]) out.push(`  ${i + 1} saved  - ${a[i] ?? ""}`, `  ${i + 1} now    + ${b[i] ?? ""}`);
  return out;
}

function main(argv) {
  const { values } = parseArgs({ args: argv, options: { check: { type: "boolean" }, "no-timing": { type: "boolean" }, "open-holdout": { type: "boolean" }, out: { type: "string" } }, strict: true, allowPositionals: false });
  if (values.check && (values.out || values["no-timing"] || values["open-holdout"])) throw new Error("--check writes nothing and times nothing: it takes no other flag");
  if (values.out !== undefined && !values.out.trim()) throw new Error("--out needs a folder");
  for (const k of ["VG_IGNORE", "VG_NO_GITIGNORE", "VG_TEST_THREADS", "VG_SPAWN_PIPELINE"]) delete process.env[k];
  const saved = readJson(join(SAVED, "1b-partition.json"));
  // once opened, the saved report holds the set, so a rebuild reads it as well
  const open = values["open-holdout"] || (saved?.sets?.heldOut?.cases !== undefined);
  const core = loadAnswers(join(REPO, "bench/arch/answers.v1.json")), dev = loadAnswers(join(REPO, "bench/arch/dev.v1.json"));
  const heldOut = open ? openHeldOut() : null;

  const say = (s) => process.stderr.write(`${s}\n`);
  const isLogical = (k) => k.pairs.some((p) => p.axis === "logical");
  // read before anything is written, so this run's own output is not "dirty"
  const timing = values.check || values["no-timing"] ? null : { invocation: ["node --experimental-strip-types --no-warnings bench/arch/run1b.mjs", ...argv].join(" "), ...measure1b([...core.filter((c) => c.set === "headline" && isLogical(c)), ...dev], say) };
  const report = buildReport1b({ core, dev, heldOut, cost: costOf(timing ?? readJson(join(SAVED, TIMING))) });
  const files = { "1b-partition.json": `${JSON.stringify(report, null, 1)}\n`, "1b-partition.md": renderReport1b(report) };

  if (values.check) {
    const said = [];
    for (const [name, text] of Object.entries(files)) {
      const path = join(SAVED, name);
      if (!existsSync(path)) { said.push(`${name}: not saved yet`); continue; }
      const was = readFileSync(path, "utf-8");
      if (was !== text) said.push(`${name} differs from the saved report:`, ...firstDifference(was, text));
    }
    if (!said.length) { console.log("the rebuilt 1B report equals the saved one, byte for byte"); return 0; }
    console.log(said.join("\n"));
    return 1;
  }
  const dir = values.out ? resolve(values.out) : SAVED;
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  if (timing) { writeFileSync(join(dir, TIMING), `${JSON.stringify(timing, null, 1)}\n`); console.log(timingLines1b(timing).join("\n")); }
  console.log(report.choice.reason);
  console.log(`written: ${dir}`);
  return 0;
}

try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
  process.stderr.write(`bench:arch:1b: ${e.message}\n`);
  process.exitCode = 2;
}
