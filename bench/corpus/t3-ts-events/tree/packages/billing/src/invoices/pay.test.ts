import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ConflictError, NotFoundError } from "../../../core/src/index.ts";
import { captureEvents, testBasics } from "../../../core/src/testing.ts";
import { createInvoice } from "./create.ts";
import { recordPayment } from "./pay.ts";
import { InMemoryInvoiceStore } from "./store.ts";

let restore = () => {};
afterEach(() => restore());

const setup = async () => {
  const deps = { invoices: new InMemoryInvoiceStore(), ...testBasics() };
  const invoice = await createInvoice(deps, {
    customerId: "cus_1",
    lines: [{ description: "Annual plan", quantity: 1, unitCents: 10000 }],
  });
  const captured = captureEvents();
  restore = captured.restore;
  return { deps, invoice, events: captured.events };
};

test("a part payment keeps the invoice open and announces nothing", async () => {
  const { deps, invoice, events } = await setup();
  const after = await recordPayment(deps, invoice.id, 4000);
  assert.equal(after.status, "open");
  assert.equal(after.paidCents, 4000);
  assert.deepEqual(events, []);
});

test("paying the rest marks it paid and announces it once", async () => {
  const { deps, invoice, events } = await setup();
  await recordPayment(deps, invoice.id, 4000);
  const after = await recordPayment(deps, invoice.id, 6000);
  assert.equal(after.status, "paid");
  assert.ok(after.paidAt);
  assert.deepEqual(events, [{ name: "invoice.paid", payload: { invoiceId: invoice.id, paidCents: 10000 } }]);
});

test("paying more than is outstanding, or a paid or unknown invoice, is refused", async () => {
  const { deps, invoice } = await setup();
  await assert.rejects(recordPayment(deps, invoice.id, 10001), ConflictError);
  await recordPayment(deps, invoice.id, 10000);
  await assert.rejects(recordPayment(deps, invoice.id, 1), ConflictError);
  await assert.rejects(recordPayment(deps, "inv_404", 100), NotFoundError);
  assert.equal((await deps.invoices.get(invoice.id))?.paidCents, 10000);
});
