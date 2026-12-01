import assert from "node:assert/strict";
import { test } from "node:test";
import { testContext } from "../testing.ts";
import { version, VERSION } from "./version.ts";

test("version prints the release", async () => {
  const { ctx, recorded } = testContext({ config: {} });
  assert.equal(await version(ctx), 0);
  assert.deepEqual(recorded.lines, [`toolbox ${VERSION}`]);
});
