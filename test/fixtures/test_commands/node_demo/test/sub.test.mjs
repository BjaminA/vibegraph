import { test } from "node:test";
import assert from "node:assert/strict";
import { sub } from "../calc.mjs";

test("sub", () => {
  assert.equal(sub(3, 1), 2);
});
