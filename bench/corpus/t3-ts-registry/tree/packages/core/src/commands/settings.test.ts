import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../config.ts";
import { testContext } from "../testing.ts";
import { settings } from "./settings.ts";

const config = loadConfig({
  TOOLBOX_LOG_LEVEL: "debug",
  TOOLBOX_API_TOKEN: "abc123",
  HOME: "/home/someone",
});

test("settings lists every setting, sorted, secrets masked", async () => {
  const { ctx, recorded } = testContext({ config });
  assert.equal(await settings(ctx), 0);
  assert.deepEqual(recorded.lines, ["API_TOKEN=****", "LOG_LEVEL=debug"]);
});

test("settings NAME prints one setting", async () => {
  const { ctx, recorded } = testContext({ config }, { args: ["LOG_LEVEL"] });
  assert.equal(await settings(ctx), 0);
  assert.deepEqual(recorded.lines, ["LOG_LEVEL=debug"]);
});

test("a setting that is not set fails with a warning", async () => {
  const { ctx, recorded } = testContext({ config }, { args: ["TARGETS"] });
  assert.equal(await settings(ctx), 1);
  assert.deepEqual(recorded.lines, []);
  assert.equal(recorded.logs[0]?.level, "warn");
});
