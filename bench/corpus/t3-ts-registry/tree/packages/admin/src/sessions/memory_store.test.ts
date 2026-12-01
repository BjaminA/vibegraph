import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemorySessionStore } from "./memory_store.ts";

const at = (iso: string) => new Date(iso);

test("list returns sessions oldest first", async () => {
  const store = new InMemorySessionStore([
    { id: "b", user: "bo", createdAt: at("2026-02-10T00:00:00Z") },
    { id: "a", user: "ana", createdAt: at("2026-01-05T00:00:00Z") },
  ]);
  assert.deepEqual((await store.list()).map((s) => s.id), ["a", "b"]);
});

test("adding a session id twice is refused", async () => {
  const store = new InMemorySessionStore();
  await store.add({ id: "a", user: "ana", createdAt: at("2026-01-05T00:00:00Z") });
  await assert.rejects(store.add({ id: "a", user: "bo", createdAt: at("2026-01-06T00:00:00Z") }));
});

test("remove says whether there was a session to remove", async () => {
  const store = new InMemorySessionStore([{ id: "a", user: "ana", createdAt: at("2026-01-05T00:00:00Z") }]);
  assert.equal(await store.remove("a"), true);
  assert.equal(await store.remove("a"), false);
  assert.equal(await store.get("a"), undefined);
});
