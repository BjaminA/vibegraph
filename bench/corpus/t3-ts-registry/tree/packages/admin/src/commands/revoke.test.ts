import assert from "node:assert/strict";
import { test } from "node:test";
import { UsageError } from "../../../core/src/index.ts";
import { testContext } from "../../../core/src/testing.ts";
import { InMemorySessionStore } from "../sessions/memory_store.ts";
import { revoke } from "./revoke.ts";

const store = () =>
  new InMemorySessionStore([
    { id: "s1", user: "ana", createdAt: new Date("2026-02-01T00:00:00Z") },
    { id: "s2", user: "bo", createdAt: new Date("2026-02-02T00:00:00Z") },
  ]);

test("revoke deletes the session and records who held it", async () => {
  const sessions = store();
  const { ctx, recorded } = testContext({ sessions }, { args: ["s1"] });
  assert.equal(await revoke(ctx), 0);
  assert.deepEqual((await sessions.list()).map((s) => s.id), ["s2"]);
  assert.deepEqual(recorded.lines, ["revoked s1"]);
  assert.deepEqual(recorded.logs, [{ level: "info", message: "session revoked", fields: { id: "s1", user: "ana" } }]);
});

test("an unknown id fails and deletes nothing", async () => {
  const sessions = store();
  const { ctx } = testContext({ sessions }, { args: ["nope"] });
  assert.equal(await revoke(ctx), 1);
  assert.equal((await sessions.list()).length, 2);
});

test("revoke with no id is a usage error", async () => {
  const { ctx } = testContext({ sessions: store() });
  await assert.rejects(revoke(ctx), UsageError);
});
