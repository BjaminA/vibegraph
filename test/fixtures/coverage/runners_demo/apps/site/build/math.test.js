"use strict";
const { expect, test } = require("vitest");
const { add } = require("./math");
test("adds", () => {
  expect(add(1, 2)).toBe(3);
});
