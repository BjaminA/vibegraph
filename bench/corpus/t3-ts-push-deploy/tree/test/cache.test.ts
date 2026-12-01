import { test } from "node:test";
import assert from "node:assert/strict";
import { TtlCache } from "../src/catalogue/cache.ts";

test("an entry expires after its TTL", () => {
  let now = 1_000;
  const cache = new TtlCache<string>(60, () => now);
  cache.set("a", "first");
  now += 59_999;
  assert.equal(cache.get("a"), "first");
  now += 1;
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.size, 0);
});

test("getOrLoad loads once while the entry lives", async () => {
  const cache = new TtlCache<number>(60, () => 0);
  let loads = 0;
  const load = async () => ++loads;
  assert.equal(await cache.getOrLoad("k", load), 1);
  assert.equal(await cache.getOrLoad("k", load), 1);
  assert.equal(loads, 1);
});

test("a TTL of 0 stores nothing", async () => {
  const cache = new TtlCache<number>(0, () => 0);
  let loads = 0;
  await cache.getOrLoad("k", async () => ++loads);
  await cache.getOrLoad("k", async () => ++loads);
  assert.equal(loads, 2);
});
