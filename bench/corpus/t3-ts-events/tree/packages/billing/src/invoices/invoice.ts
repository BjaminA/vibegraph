import type { Clock, IdSource, Logger } from "../../../core/src/index.ts";
import type { InvoiceStore } from "./store.ts";

export type InvoiceStatus = "open" | "paid" | "void";

export interface InvoiceLine {
  description: string;
  quantity: number;
  unitCents: number;
}

export interface Invoice {
  id: string;
  customerId: string;
  lines: InvoiceLine[];
  totalCents: number;
  paidCents: number;
  status: InvoiceStatus;
  createdAt: Date;
  paidAt?: Date;
  voidedAt?: Date;
  voidReason?: string;
}

/** What every invoice operation takes first. */
export interface InvoiceDeps {
  invoices: InvoiceStore;
  clock: Clock;
  ids: IdSource;
  logger: Logger;
}

export const lineTotal = (line: InvoiceLine): number => line.quantity * line.unitCents;

export const invoiceTotal = (lines: readonly InvoiceLine[]): number =>
  lines.reduce((total, line) => total + lineTotal(line), 0);
