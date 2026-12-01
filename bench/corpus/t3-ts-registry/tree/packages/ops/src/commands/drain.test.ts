import assert from "node:assert/strict";
import { test } from "node:test";
import { UsageError } from "../../../core/src/index.ts";
import { testContext } from "../../../core/src/testing.ts";
import type { OpsServices } from "../services.ts";
import { drain } from "./drain.ts";

const services = (drained: string[]): OpsServices => ({
  probe: { check: async () => ({ ok: true, latencyMs: 0 }) },
  pool: {
    workers: async () => ["w1", "w2"],
    drain: async (worker) => {
      drained.push(worker);
    },
  },
  targets: [],
});

test("drain asks the pool to drain a known worker", async () => {
  const drained: string[] = [];
  const { ctx, recorded } = testContext(services(drained), { args: ["w2"] });
  assert.equal(await drain(ctx), 0);
  assert.deepEqual(drained, ["w2"]);
  assert.deepEqual(recorded.lines, ["draining w2"]);
});

test("an unknown worker fails and drains nothing", async () => {
  const drained: string[] = [];
  const { ctx } = testContext(services(drained), { args: ["w9"] });
  assert.equal(await drain(ctx), 1);
  assert.deepEqual(drained, []);
});

test("drain with no worker is a usage error", async () => {
  const { ctx } = testContext(services([]));
  await assert.rejects(drain(ctx), UsageError);
});
