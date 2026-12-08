import { test } from "node:test";
import assert from "node:assert/strict";
import { add } from "../calc.mjs";

test("twice", () => {
  assert.equal(add(2, 2), 4);
});
