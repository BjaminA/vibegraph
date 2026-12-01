import { ConflictError, emit, NotFoundError, ValidationError } from "../../../core/src/index.ts";
import type { Invoice, InvoiceDeps } from "./invoice.ts";

/** Cancels an open invoice nobody has paid anything against. */
export async function voidInvoice(deps: InvoiceDeps, invoiceId: string, reason: string): Promise<Invoice> {
  if (!reason.trim()) throw new ValidationError("voiding an invoice needs a reason");
  const invoice = await deps.invoices.get(invoiceId);
  if (!invoice) throw new NotFoundError("invoice", invoiceId);
  if (invoice.status !== "open") throw new ConflictError(`invoice ${invoiceId} is ${invoice.status}`);
  if (invoice.paidCents > 0) {
    throw new ConflictError(`invoice ${invoiceId} has ${invoice.paidCents} paid against it and cannot be voided`);
  }
  invoice.status = "void";
  invoice.voidedAt = deps.clock.now();
  invoice.voidReason = reason;
  await deps.invoices.save(invoice);
  deps.logger.info("invoice voided", { invoiceId, reason });
  emit("invoice.voided", { invoiceId, reason });
  return invoice;
}
