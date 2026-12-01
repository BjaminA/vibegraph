// A derived step's output, read safely (2026-10-26: on a 1,905-file project
// the thread batch passed the longest string Node can hold, and the server
// died reading it): one value per line parsed as each line ends; a bounded
// collector that stops the child and fails the step past its bound; an input
// too large to serialise refused rather than thrown.
//
//   npm run test:child-output
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { NdjsonReader } from "../src/server/ndjson.ts";
import { collectOutput, writeJson } from "../src/server/child_output.ts";

test("one value per line, across chunks; a line that is not JSON is counted, not thrown", () => {
  const r = new NdjsonReader();
  r.push(Buffer.from('{"a":1}\n{"b":'));
  r.push(Buffer.from('2}\nnot json\n{"c"'));
  r.push(Buffer.from(":3}"));
  r.end();
  assert.deepEqual(r.items, [{ a: 1 }, { b: 2 }, { c: 3 }]);
  assert.equal(r.bad, 1);
});

const run = (script, max) => new Promise((resolve) => {
  const child = spawn(process.execPath, ["-e", script], { stdio: ["pipe", "pipe", "pipe"] });
  const out = collectOutput(child, max);
  child.on("close", () => resolve(out));
  child.stdin.end();
});

test("the collector: JSON within the bound; past it the child is stopped and the step says why", async () => {
  assert.deepEqual((await run("process.stdout.write(JSON.stringify({ok:true}))", 1024)).json(), { value: { ok: true } });
  const big = await run("for (let i = 0; i < 200; i++) process.stdout.write('x'.repeat(1000))", 10_000);
  assert.match(big.json().error, /passed 0 MB, more than one message can hold/);
  const err = await run("process.stderr.write('boom'); process.stdout.write('not json')", 1024);
  assert.ok(err.json().error);
  assert.equal(err.stderr(), "boom");
});

test("an input too large to serialise is refused and the child stopped", () => {
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], { stdio: ["pipe", "pipe", "pipe"] });
  const cyclic = {}; cyclic.self = cyclic;
  assert.equal(writeJson(child, cyclic), false);
  assert.equal(child.killed, true);
});
