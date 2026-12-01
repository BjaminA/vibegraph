import assert from "node:assert/strict";
import { test } from "node:test";
import { ValidationError } from "./errors.ts";
import { assertCents, assertPositiveCents, formatCents, sumCents } from "./money.ts";

test("cents must be whole and not negative", () => {
  assert.doesNotThrow(() => assertCents(0));
  assert.doesNotThrow(() => assertCents(1999));
  assert.throws(() => assertCents(19.99), ValidationError);
  assert.throws(() => assertCents(-1), ValidationError);
  assert.throws(() => assertPositiveCents(0), ValidationError);
});

test("sums and formats", () => {
  assert.equal(sumCents([1000, 250, 5]), 1255);
  assert.equal(sumCents([]), 0);
  assert.equal(formatCents(1255), "12.55 EUR");
  assert.equal(formatCents(5, "GBP"), "0.05 GBP");
  assert.equal(formatCents(-300), "-3.00 EUR");
});
