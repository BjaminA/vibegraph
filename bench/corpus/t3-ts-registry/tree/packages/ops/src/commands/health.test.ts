import assert from "node:assert/strict";
import { test } from "node:test";
import { testContext } from "../../../core/src/testing.ts";
import type { HealthProbe, OpsServices, WorkerPool } from "../services.ts";
import { health } from "./health.ts";

const noPool: WorkerPool = {
  workers: async () => [],
  drain: async () => {},
};

const probe = (down: Record<string, string>): HealthProbe => ({
  async check(target) {
    if (target in down) throw new Error(down[target]);
    return { ok: true, latencyMs: 12 };
  },
});

const services = (targets: string[], down: Record<string, string> = {}): OpsServices => ({
  probe: probe(down),
  pool: noPool,
  targets,
});

test("health reports every target up", async () => {
  const { ctx, recorded } = testContext(services(["http://a", "http://b"]));
  assert.equal(await health(ctx), 0);
  assert.deepEqual(recorded.lines, ["up\thttp://a\t12ms", "up\thttp://b\t12ms"]);
});

test("a target that cannot be reached is down and the exit code says so", async () => {
  const { ctx, recorded } = testContext(services(["http://a", "http://b"], { "http://b": "connection refused" }));
  assert.equal(await health(ctx), 69);
  assert.deepEqual(recorded.lines, ["up\thttp://a\t12ms", "down\thttp://b\t0ms\tconnection refused"]);
  assert.deepEqual(recorded.logs.at(-1)?.fields, { down: ["http://b"] });
});

test("no targets is a warning, not a failure", async () => {
  const { ctx, recorded } = testContext(services([]));
  assert.equal(await health(ctx), 0);
  assert.equal(recorded.logs[0]?.level, "warn");
});
