import assert from "node:assert/strict";
import { test } from "node:test";
import { UsageError } from "../../../core/src/index.ts";
import { testContext } from "../../../core/src/testing.ts";
import { InMemorySessionStore } from "../sessions/memory_store.ts";
import { list } from "./list.ts";

const store = () =>
  new InMemorySessionStore([
    { id: "s1", user: "ana", createdAt: new Date("2026-02-27T12:00:00Z") },
    { id: "s2", user: "bo", createdAt: new Date("2026-01-30T12:00:00Z") },
    { id: "s3", user: "ana", createdAt: new Date("2026-02-20T12:00:00Z") },
  ]);

test("list prints every session, oldest first, with its age", async () => {
  const { ctx, recorded } = testContext({ sessions: store() });
  assert.equal(await list(ctx), 0);
  assert.deepEqual(recorded.lines, [
    "s2\tbo\t2026-01-30T12:00:00.000Z\t30d",
    "s3\tana\t2026-02-20T12:00:00.000Z\t9d",
    "s1\tana\t2026-02-27T12:00:00.000Z\t2d",
  ]);
});

test("list --user keeps one user's sessions", async () => {
  const { ctx, recorded } = testContext({ sessions: store() }, { flags: { user: "ana" } });
  assert.equal(await list(ctx), 0);
  assert.deepEqual(recorded.lines.map((l) => l.split("\t")[0]), ["s3", "s1"]);
});

test("list --limit stops after N sessions", async () => {
  const { ctx, recorded } = testContext({ sessions: store() }, { flags: { limit: "1" } });
  assert.equal(await list(ctx), 0);
  assert.equal(recorded.lines.length, 1);
});

test("list --limit with no number is a usage error", async () => {
  const { ctx } = testContext({ sessions: store() }, { flags: { limit: true } });
  await assert.rejects(list(ctx), UsageError);
});
