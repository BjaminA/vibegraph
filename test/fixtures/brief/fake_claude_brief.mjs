#!/usr/bin/env node
/**
 * Stub `claude -p --output-format json` for the Brief (test/brief_purpose.test.mjs).
 * It answers from the prompt it is given, as a model would:
 *
 *   - every box listed under SILENT BOXES gets a full scope, citing the first
 *     code line the prompt showed for it;
 *   - every box named in PURPOSE LINES gets a purpose line, citing its own id.
 *
 * With FAKE_BRIEF_SKIP_PURPOSE=1 it answers no purpose line (and logs none).
 * Each call appends one JSON line {silent, purpose} to $FAKE_BRIEF_LOG, so a
 * test can count the calls and see what each one asked.
 */
import { appendFileSync, readFileSync } from "node:fs";

const dash = process.argv.indexOf("--");
const prompt = dash >= 0 ? process.argv[dash + 1] ?? "" : readFileSync(0, "utf-8");
const lines = prompt.split("\n");
const silent = [];
for (let i = 0; i < lines.length; i++) {
  const m = /^BOX (\S+) — /.exec(lines[i]);
  if (!m) continue;
  let cite = null;
  for (let j = i + 1; j < lines.length && !lines[j].startsWith("BOX "); j++) {
    const c = /^([^\s:]+):(\d+): /.exec(lines[j]);
    if (c) { cite = `${c[1]}:${c[2]}`; break; }
  }
  silent.push({ id: m[1], cite });
}
// FAKE_BRIEF_SKIP_PURPOSE=1: a model that answers no purpose line
const purposeLine = process.env.FAKE_BRIEF_SKIP_PURPOSE ? null : /^PURPOSE LINES:.*Boxes: (.*)$/m.exec(prompt);
const purpose = purposeLine ? purposeLine[1].split(", ").map((s) => s.trim()).filter(Boolean) : [];
if (process.env.FAKE_BRIEF_LOG) appendFileSync(process.env.FAKE_BRIEF_LOG, JSON.stringify({ silent: silent.map((s) => s.id), purpose }) + "\n");

const reply = {
  spec: { function: [], method: [], feature: [] },
  groups: [],
  names: {},
  scopes: [
    ...silent.map((s) => ({ box: s.id, summary: `Stub scope for ${s.id}: the job hands it one record each night.`, cites: s.cite ? [s.cite] : [] })),
    ...purpose.map((id) => ({ box: id, summary: `Keeps the nightly sync going through ${id}.`, cites: [id] })),
  ],
  primaryPath: null,
  omitted: [],
};
process.stdout.write(JSON.stringify({ result: "```json\n" + JSON.stringify(reply, null, 2) + "\n```", is_error: false, session_id: "fake-brief" }));
process.exit(0);
