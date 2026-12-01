import assert from "node:assert/strict";
import { test } from "node:test";
import { ValidationError } from "../../../core/src/index.ts";
import { quoteCents } from "./rates.ts";

test("a started kilogram is charged in full", () => {
  assert.equal(quoteCents("domestic", 1), 570);
  assert.equal(quoteCents("domestic", 1000), 570);
  assert.equal(quoteCents("domestic", 1001), 690);
  assert.equal(quoteCents("world", 2500), 4050);
});

test("an unknown zone or a fractional weight is refused", () => {
  assert.throws(() => quoteCents("moon", 100), ValidationError);
  assert.throws(() => quoteCents("eu", 0.5), ValidationError);
});
