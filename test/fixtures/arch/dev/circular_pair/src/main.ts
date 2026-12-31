// Starts the practice's server and mounts every route on it.
import express from "express";
import { bookRoutes } from "./appointments/book";
import { stockRoutes } from "./cupboard/stock";
import { cancelRoutes } from "./desk/cancel";
import { dispenseRoutes } from "./desk/dispense";
import { optOutRoutes } from "./desk/optout";
import { todayRoutes } from "./desk/today";
import { vaccineRoutes } from "./messages/vaccines";
import { visitRoutes } from "./messages/visits";
import { logEvent } from "./support/log";

const app = express();
app.use(express.json());
app.use(bookRoutes);
app.use(cancelRoutes);
app.use(visitRoutes);
app.use(vaccineRoutes);
app.use(optOutRoutes);
app.use(stockRoutes);
app.use(dispenseRoutes);
app.use(todayRoutes);

const port = Number(process.env.PORT ?? 8090);
app.listen(port, () => logEvent("listening", { port }));
