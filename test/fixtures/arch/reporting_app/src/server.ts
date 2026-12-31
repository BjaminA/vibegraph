// Starts the application: one HTTP server, every route mounted on it.
import express from "express";
import { downloadRoutes } from "./handlers/download";
import { healthRoutes } from "./handlers/health";
import { refundRoutes } from "./handlers/refund";
import { invoiceRoutes } from "./invoices/routes";
import { logEvent } from "./lib/log";
import { revenueRoutes } from "./revenue/routes";

const app = express();
app.use(express.json());
app.use(invoiceRoutes);
app.use(revenueRoutes);
app.use(refundRoutes);
app.use(downloadRoutes);
app.use(healthRoutes);

const port = Number(process.env.PORT ?? 8080);
app.listen(port, () => logEvent("listening", { port }));
