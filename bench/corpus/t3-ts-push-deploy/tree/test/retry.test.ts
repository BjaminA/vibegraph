import { test } from "node:test";
import assert from "node:assert/strict";
import { withRetry } from "../src/http/retry.ts";

test("waits twice as long before each retry", async () => {
  const waits: number[] = [];
  let tries = 0;
  const result = await withRetry(
    async () => {
      tries++;
      if (tries < 3) throw new Error("not yet");
      return "done";
    },
    { attempts: 3, backoffMs: 10, shouldRetry: () => true, sleep: async (ms) => void waits.push(ms) },
  );
  assert.equal(result, "done");
  assert.deepEqual(waits, [10, 20]);
});

test("gives up after the last attempt", async () => {
  let tries = 0;
  await assert.rejects(
    withRetry(
      async () => {
        tries++;
        throw new Error("never");
      },
      { attempts: 2, backoffMs: 1, shouldRetry: () => true, sleep: async () => {} },
    ),
    /never/,
  );
  assert.equal(tries, 3);
});

test("does not retry what shouldRetry refuses", async () => {
  let tries = 0;
  await assert.rejects(
    withRetry(
      async () => {
        tries++;
        throw new Error("final");
      },
      { attempts: 5, backoffMs: 1, shouldRetry: () => false, sleep: async () => {} },
    ),
    /final/,
  );
  assert.equal(tries, 1);
});
