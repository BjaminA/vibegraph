import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ConflictError } from "../../../core/src/index.ts";
import { captureEvents, testBasics } from "../../../core/src/testing.ts";
import { changeEmail, normaliseEmail } from "./email.ts";
import { openAccount } from "./open.ts";
import { InMemoryAccountStore } from "./store.ts";

let restore = () => {};
afterEach(() => restore());

test("addresses are trimmed and lower-cased", () => {
  assert.equal(normaliseEmail(" Bo@Example.org"), "bo@example.org");
});

test("a change of email is kept and announced with the old address", async () => {
  const d = { accounts: new InMemoryAccountStore(), ...testBasics() };
  const account = await openAccount(d, { email: "ana@example.com", name: "Ana" });
  const captured = captureEvents();
  restore = captured.restore;
  await changeEmail(d, account.id, "Ana@New.example");
  assert.equal((await d.accounts.get(account.id))?.email, "ana@new.example");
  assert.deepEqual(captured.events, [
    { name: "account.email_changed", payload: { accountId: account.id, previous: "ana@example.com", email: "ana@new.example" } },
  ]);
});

test("an address another account holds is refused", async () => {
  const d = { accounts: new InMemoryAccountStore(), ...testBasics() };
  await openAccount(d, { email: "ana@example.com", name: "Ana" });
  const bo = await openAccount(d, { email: "bo@example.com", name: "Bo" });
  await assert.rejects(changeEmail(d, bo.id, "ANA@example.com"), ConflictError);
});
