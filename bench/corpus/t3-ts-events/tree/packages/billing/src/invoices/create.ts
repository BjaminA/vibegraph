import { assertCents, emit, ValidationError } from "../../../core/src/index.ts";
import { invoiceTotal, type Invoice, type InvoiceDeps, type InvoiceLine } from "./invoice.ts";

export interface NewInvoice {
  customerId: string;
  lines: InvoiceLine[];
}

export async function createInvoice(deps: InvoiceDeps, input: NewInvoice): Promise<Invoice> {
  if (!input.customerId) throw new ValidationError("an invoice needs a customer");
  if (input.lines.length === 0) throw new ValidationError("an invoice needs at least one line");
  for (const line of input.lines) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      throw new ValidationError(`quantity must be a whole number of at least 1, got ${line.quantity}`);
    }
    assertCents(line.unitCents, "unit price");
  }
  const invoice: Invoice = {
    id: deps.ids.next("inv"),
    customerId: input.customerId,
    lines: input.lines.map((line) => ({ ...line })),
    totalCents: invoiceTotal(input.lines),
    paidCents: 0,
    status: "open",
    createdAt: deps.clock.now(),
  };
  await deps.invoices.save(invoice);
  deps.logger.info("invoice created", { invoiceId: invoice.id, totalCents: invoice.totalCents });
  emit("invoice.created", { invoiceId: invoice.id, customerId: invoice.customerId, totalCents: invoice.totalCents });
  return invoice;
}
