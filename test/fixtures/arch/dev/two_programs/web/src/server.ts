// Starts the public site's API.
import express from "express";
import { logEvent } from "./log";
import { accountRoutes } from "./routes/account";
import { episodeRoutes } from "./routes/episodes";
import { memberRoutes } from "./routes/members";
import { publishRoutes } from "./routes/publish";

const app = express();
app.use(express.json());
app.use(episodeRoutes);
app.use(publishRoutes);
app.use(memberRoutes);
app.use(accountRoutes);

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => logEvent("listening", { port }));
