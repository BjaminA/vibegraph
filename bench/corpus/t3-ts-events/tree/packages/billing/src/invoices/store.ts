import type { Invoice } from "./invoice.ts";

/** Invoices by id. A store hands out copies: a change is kept only once it is saved. */
export interface InvoiceStore {
  get(id: string): Promise<Invoice | undefined>;
  save(invoice: Invoice): Promise<void>;
  listByCustomer(customerId: string): Promise<Invoice[]>;
}

export class InMemoryInvoiceStore implements InvoiceStore {
  private readonly byId = new Map<string, Invoice>();

  constructor(initial: readonly Invoice[] = []) {
    for (const invoice of initial) this.byId.set(invoice.id, structuredClone(invoice));
  }

  async get(id: string): Promise<Invoice | undefined> {
    const invoice = this.byId.get(id);
    return invoice && structuredClone(invoice);
  }

  async save(invoice: Invoice): Promise<void> {
    this.byId.set(invoice.id, structuredClone(invoice));
  }

  async listByCustomer(customerId: string): Promise<Invoice[]> {
    return [...this.byId.values()]
      .filter((invoice) => invoice.customerId === customerId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((invoice) => structuredClone(invoice));
  }
}
