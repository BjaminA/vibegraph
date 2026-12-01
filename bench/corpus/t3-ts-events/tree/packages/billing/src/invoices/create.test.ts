import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ValidationError } from "../../../core/src/index.ts";
import { captureEvents, TEST_NOW, testBasics } from "../../../core/src/testing.ts";
import { createInvoice } from "./create.ts";
import { InMemoryInvoiceStore } from "./store.ts";

let restore = () => {};
afterEach(() => restore());

const deps = () => ({ invoices: new InMemoryInvoiceStore(), ...testBasics() });

test("an invoice is stored open with its total, and announced", async () => {
  const captured = captureEvents();
  restore = captured.restore;
  const d = deps();
  const invoice = await createInvoice(d, {
    customerId: "cus_1",
    lines: [
      { description: "Annual plan", quantity: 1, unitCents: 12000 },
      { description: "Extra seat", quantity: 3, unitCents: 1500 },
    ],
  });
  assert.equal(invoice.id, "inv_1");
  assert.equal(invoice.totalCents, 16500);
  assert.equal(invoice.status, "open");
  assert.deepEqual(invoice.createdAt, TEST_NOW);
  assert.deepEqual(await d.invoices.get("inv_1"), invoice);
  assert.deepEqual(captured.events, [
    { name: "invoice.created", payload: { invoiceId: "inv_1", customerId: "cus_1", totalCents: 16500 } },
  ]);
});

test("an invoice with no lines or a fractional price is refused", async () => {
  const d = deps();
  await assert.rejects(createInvoice(d, { customerId: "cus_1", lines: [] }), ValidationError);
  await assert.rejects(
    createInvoice(d, { customerId: "cus_1", lines: [{ description: "Plan", quantity: 1, unitCents: 99.5 }] }),
    ValidationError,
  );
  assert.deepEqual(await d.invoices.listByCustomer("cus_1"), []);
});
