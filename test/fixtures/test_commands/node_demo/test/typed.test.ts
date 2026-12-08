import { test } from "node:test";
import assert from "node:assert/strict";
import { add } from "../calc.mjs";

test("typed", () => {
  const n: number = add(1, 1);
  assert.equal(n, 2);
});
