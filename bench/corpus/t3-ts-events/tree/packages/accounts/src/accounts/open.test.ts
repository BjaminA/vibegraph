import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ConflictError, ValidationError } from "../../../core/src/index.ts";
import { captureEvents, testBasics } from "../../../core/src/testing.ts";
import { closeAccount, openAccount } from "./open.ts";
import { InMemoryAccountStore } from "./store.ts";

let restore = () => {};
afterEach(() => restore());

const deps = () => ({ accounts: new InMemoryAccountStore(), ...testBasics() });

test("an account is opened with its email normalised, and announced", async () => {
  const captured = captureEvents();
  restore = captured.restore;
  const d = deps();
  const account = await openAccount(d, { email: "  Ana@Example.COM ", name: "Ana" });
  assert.equal(account.email, "ana@example.com");
  assert.deepEqual(captured.events, [{ name: "account.opened", payload: { accountId: "acct_1", email: "ana@example.com" } }]);
});

test("an email already in use, however spelled, is refused", async () => {
  const d = deps();
  await openAccount(d, { email: "ana@example.com", name: "Ana" });
  await assert.rejects(openAccount(d, { email: "ANA@example.com", name: "Other" }), ConflictError);
  await assert.rejects(openAccount(d, { email: "not-an-address", name: "Bo" }), ValidationError);
});

test("closing is announced once", async () => {
  const d = deps();
  const account = await openAccount(d, { email: "bo@example.com", name: "Bo" });
  const captured = captureEvents();
  restore = captured.restore;
  await closeAccount(d, account.id);
  await closeAccount(d, account.id);
  assert.deepEqual(captured.events, [{ name: "account.closed", payload: { accountId: account.id } }]);
});
