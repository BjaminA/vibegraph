import assert from "node:assert/strict";
import { test } from "node:test";
import { validateEmail, validateLogin, validateRole } from "./validate.ts";

test("a login is trimmed and lower-cased", () => {
  assert.equal(validateLogin("  Mary-Ann  "), "mary-ann");
});

test("a login is 3 to 32 characters with no hyphen at either end", () => {
  assert.equal(validateLogin("abc"), "abc");
  assert.equal(validateLogin("a".repeat(32)), "a".repeat(32));
  for (const bad of ["ab", "a".repeat(33), "-abc", "abc-", "a_b", "a b", 7]) {
    assert.throws(() => validateLogin(bad), /login/);
  }
});

test("an email address needs a local part, an @ and a dotted domain", () => {
  assert.equal(validateEmail(" ada@example.com "), "ada@example.com");
  for (const bad of ["ada", "ada@", "@example.com", "ada@example", null]) {
    assert.throws(() => validateEmail(bad), /email/);
  }
});

test("a role is member, admin or owner", () => {
  assert.equal(validateRole("owner"), "owner");
  assert.throws(() => validateRole("root"), /role/);
});
