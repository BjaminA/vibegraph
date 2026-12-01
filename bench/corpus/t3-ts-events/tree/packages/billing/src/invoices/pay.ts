import { assertPositiveCents, ConflictError, emit, NotFoundError } from "../../../core/src/index.ts";
import type { Invoice, InvoiceDeps } from "./invoice.ts";

/** Records a payment against an open invoice; the invoice is paid once nothing is outstanding. */
export async function recordPayment(deps: InvoiceDeps, invoiceId: string, amountCents: number): Promise<Invoice> {
  assertPositiveCents(amountCents, "payment");
  const invoice = await deps.invoices.get(invoiceId);
  if (!invoice) throw new NotFoundError("invoice", invoiceId);
  if (invoice.status !== "open") throw new ConflictError(`invoice ${invoiceId} is ${invoice.status}`);
  const outstanding = invoice.totalCents - invoice.paidCents;
  if (amountCents > outstanding) {
    throw new ConflictError(`a payment of ${amountCents} is more than the ${outstanding} outstanding on ${invoiceId}`);
  }
  invoice.paidCents += amountCents;
  if (invoice.paidCents === invoice.totalCents) {
    invoice.status = "paid";
    invoice.paidAt = deps.clock.now();
  }
  await deps.invoices.save(invoice);
  deps.logger.info("payment recorded", { invoiceId, amountCents, paidCents: invoice.paidCents });
  if (invoice.status === "paid") emit("invoice.paid", { invoiceId, paidCents: invoice.paidCents });
  return invoice;
}
