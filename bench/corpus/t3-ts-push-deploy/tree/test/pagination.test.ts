import { test } from "node:test";
import assert from "node:assert/strict";
import { PaginationError, parsePage } from "../src/util/pagination.ts";

const limits = { defaultSize: 20, maxSize: 100 };

test("defaults to the first page and the default size", () => {
  assert.deepEqual(parsePage({}, limits), { page: 1, size: 20 });
});

test("reads page and size", () => {
  assert.deepEqual(parsePage({ page: "3", size: "50" }, limits), { page: 3, size: 50 });
});

test("a size above the maximum is an error, not clamped", () => {
  assert.throws(() => parsePage({ size: "101" }, limits), PaginationError);
});

test("page 0, negative or fractional values are errors", () => {
  for (const page of ["0", "-1", "1.5", "two"]) {
    assert.throws(() => parsePage({ page }, limits), PaginationError, page);
  }
});
