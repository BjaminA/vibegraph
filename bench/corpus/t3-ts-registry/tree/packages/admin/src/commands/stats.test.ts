import assert from "node:assert/strict";
import { test } from "node:test";
import { testContext } from "../../../core/src/testing.ts";
import { InMemorySessionStore } from "../sessions/memory_store.ts";
import { stats } from "./stats.ts";

test("stats counts sessions per user, most first", async () => {
  const sessions = new InMemorySessionStore([
    { id: "s1", user: "bo", createdAt: new Date("2026-02-01T00:00:00Z") },
    { id: "s2", user: "ana", createdAt: new Date("2026-02-02T00:00:00Z") },
    { id: "s3", user: "ana", createdAt: new Date("2026-02-03T00:00:00Z") },
  ]);
  const { ctx, recorded } = testContext({ sessions });
  assert.equal(await stats(ctx), 0);
  assert.deepEqual(recorded.lines, ["ana\t2", "bo\t1", "total\t3"]);
});

test("stats on an empty store prints a zero total", async () => {
  const { ctx, recorded } = testContext({ sessions: new InMemorySessionStore() });
  assert.equal(await stats(ctx), 0);
  assert.deepEqual(recorded.lines, ["total\t0"]);
});
