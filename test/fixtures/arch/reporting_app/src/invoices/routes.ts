import { Router, type Request, type Response } from "express";
import { query } from "../lib/db";
import { logEvent } from "../lib/log";
import { taxOn } from "./tax";

export const invoiceRoutes = Router();

/** Creates an invoice for a customer's order. */
async function createInvoice(req: Request, res: Response): Promise<void> {
  const { customer, net } = req.body;
  const tax = taxOn(net);
  const rows = await query(
    "INSERT INTO invoices (customer, net, tax, issued_at) VALUES ($1, $2, $3, now()) RETURNING id",
    [customer, net, tax],
  );
  logEvent("invoice_created", { id: rows[0].id });
  res.status(201).json({ id: rows[0].id, total: net + tax });
}

/** Returns one invoice by its number. */
async function showInvoice(req: Request, res: Response): Promise<void> {
  const rows = await query("SELECT id, customer, net, tax, issued_at FROM invoices WHERE id = $1", [req.params.id]);
  if (!rows.length) {
    res.status(404).end();
    return;
  }
  res.json(rows[0]);
}

invoiceRoutes.post("/invoices", createInvoice);
invoiceRoutes.get("/invoices/:id", showInvoice);
