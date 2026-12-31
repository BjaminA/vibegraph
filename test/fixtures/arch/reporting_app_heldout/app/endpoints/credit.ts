import { logEvent } from "../util/logger";
import { query } from "../util/postgres";
import { taxOn } from "../accounts/vat";
import { Router, type Request, type Response } from "express";

export const refundRoutes = Router();

/** Returns part of an invoice's amount to the customer. */
async function refundInvoice(req: Request, res: Response): Promise<void> {
  const { net } = req.body;
  await query("UPDATE invoices SET net = net - $1, tax = tax - $2 WHERE id = $3", [net, taxOn(net), req.params.id]);
  logEvent("invoice_refunded", { id: req.params.id });
  res.status(204).end();
}

refundRoutes.post("/invoices/:id/refund", refundInvoice);
