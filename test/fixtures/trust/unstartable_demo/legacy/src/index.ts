// The old API server. Its orders routes were moved out and never brought back.
import express from "express";
import { health } from "./routes/health";
import { orders } from "./routes/orders";
import settings from "./data.json";

const app = express();
app.use("/health", health);
app.use("/orders", orders);
app.listen(settings.port);
