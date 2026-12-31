// Starts the application: one HTTP server, every route mounted on it.
import { revenueRoutes } from "./analysis/monthly";
import { refundRoutes } from "./endpoints/credit";
import { downloadRoutes } from "./endpoints/csv";
import { healthRoutes } from "./endpoints/ping";
import { invoiceRoutes } from "./accounts/issue";
import { logEvent } from "./util/logger";
import express from "express";

const app = express();
app.use(express.json());
app.use(healthRoutes);
app.use(downloadRoutes);
app.use(revenueRoutes);
app.use(refundRoutes);
app.use(invoiceRoutes);

const port = Number(process.env.PORT ?? 8080);
app.listen(port, () => logEvent("listening", { port }));
