import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ConflictError, ValidationError } from "../../../core/src/index.ts";
import { captureEvents, TEST_NOW, testBasics } from "../../../core/src/testing.ts";
import { createInvoice } from "./create.ts";
import { recordPayment } from "./pay.ts";
import { InMemoryInvoiceStore } from "./store.ts";
import { voidInvoice } from "./void.ts";

let restore = () => {};
afterEach(() => restore());

const setup = async () => {
  const deps = { invoices: new InMemoryInvoiceStore(), ...testBasics() };
  const invoice = await createInvoice(deps, {
    customerId: "cus_1",
    lines: [{ description: "Annual plan", quantity: 1, unitCents: 10000 }],
  });
  return { deps, invoice };
};

test("an unpaid invoice is voided with its reason, and announced", async () => {
  const { deps, invoice } = await setup();
  const captured = captureEvents();
  restore = captured.restore;
  const after = await voidInvoice(deps, invoice.id, "sent twice");
  assert.equal(after.status, "void");
  assert.deepEqual(after.voidedAt, TEST_NOW);
  assert.equal(after.voidReason, "sent twice");
  assert.deepEqual(captured.events, [{ name: "invoice.voided", payload: { invoiceId: invoice.id, reason: "sent twice" } }]);
  const { records } = deps;
  assert.deepEqual(records.at(-1), { level: "info", message: "invoice voided", fields: { invoiceId: invoice.id, reason: "sent twice" } });
});

test("an invoice with money paid against it cannot be voided", async () => {
  const { deps, invoice } = await setup();
  await recordPayment(deps, invoice.id, 2500);
  await assert.rejects(voidInvoice(deps, invoice.id, "changed mind"), ConflictError);
  assert.equal((await deps.invoices.get(invoice.id))?.status, "open");
});

test("a void with no reason is refused", async () => {
  const { deps, invoice } = await setup();
  await assert.rejects(voidInvoice(deps, invoice.id, "  "), ValidationError);
});
