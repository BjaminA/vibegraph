// The harvest as one read (2026-11-13, bench h014 amendment 2,
// src/server/harvest_window.ts): every candidate, comments first, grouped by
// file, each as its line and the start of its sentence, stopped before the
// 30,000 characters Claude Code shows of one command. Off unless
// VG_HARVEST_WINDOW=1: unset, `constraints harvest` prints what it did.
//
//   npm run test:harvest-window
import { actAsPerson } from "./helpers/person.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { harvestRules } from "../src/server/rule_harvest.ts";
import { formatHarvestWindow, WINDOW_CHARS } from "../src/server/harvest_window.ts";
import { runConstraints } from "../scripts/cli/constraints.mjs";
actAsPerson();

const FLEET = "examples/fleet-telemetry";
const env = buildPolyglotEnvelope(FLEET, { skipSystem: true }).envelope;
const report = harvestRules(FLEET, env, buildStackIndex(env, FLEET), { commits: false, min: 0 });

test("every candidate fits on the fleet example; each line is a place and at most 60 characters of its sentence", () => {
  const out = formatHarvestWindow(report);
  assert.ok(out.length <= WINDOW_CHARS, `${out.length} characters`);
  assert.match(out, /Every candidate is shown\./);
  const rows = out.split("\n").filter((l) => /^ {2}\S+ [phdcm] /.test(l));
  assert.equal(rows.length, report.candidates.length, "one line a candidate");
  for (const l of rows) assert.ok(l.replace(/^ {2}\S+ [phdcm] /, "").length <= 60, l);
});

test("comments come before prose, and the window stops at the first line that does not fit, saying how many it left", () => {
  const out = formatHarvestWindow(report, { limit: 1500 });
  assert.ok(out.length <= 1500 + 200, `${out.length}`);
  const left = Number(/(\d+) more candidate\(s\) not shown/.exec(out)?.[1]);
  const shown = out.split("\n").filter((l) => /^ {2}\S+ [phdcm] /.test(l)).length;
  assert.equal(left + shown, report.candidates.length);
  const letters = out.split("\n").filter((l) => /^ {2}\S+ [phdcm] /.test(l)).map((l) => l.split(" ")[3]);
  const firstProse = letters.indexOf("p");
  if (firstProse !== -1) assert.ok(letters.slice(firstProse).every((x) => x === "p"), "nothing after prose but prose");
  const hasComment = report.candidates.some((c) => c.where === "comment");
  if (hasComment) assert.equal(letters[0], "c", "a comment leads");
});

test("the CLI uses it only with VG_HARVEST_WINDOW=1; unset, the old list is printed", () => {
  const root = mkdtempSync(join(tmpdir(), "vg-window-"));
  try {
    cpSync(FLEET, root, { recursive: true });
    delete process.env.VG_HARVEST_WINDOW;
    const off = runConstraints({ root, sub: "harvest", values: {} }).lines.join("\n");
    assert.match(off, /^\[\s*\d+\] /m, "the old list: a score in brackets");
    assert.doesNotMatch(off, /Read this whole output/);
    process.env.VG_HARVEST_WINDOW = "1";
    const on = runConstraints({ root, sub: "harvest", values: {} }).lines.join("\n");
    assert.match(on, /Read this whole output/);
    assert.ok(on.length <= WINDOW_CHARS);
  } finally {
    delete process.env.VG_HARVEST_WINDOW;
    rmSync(root, { recursive: true, force: true });
  }
});
