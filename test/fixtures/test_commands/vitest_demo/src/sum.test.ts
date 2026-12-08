import { expect, test } from "vitest";
import { sum } from "./sum";

test("outside the include list", () => {
  expect(sum(0, 0)).toBe(0);
});
