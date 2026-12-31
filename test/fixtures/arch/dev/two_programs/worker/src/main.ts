// Starts the worker. Only the web server on the same machine may call it.
import express from "express";
import { convertRoutes } from "./convert";
import { feedRoutes } from "./feed";

const app = express();
app.use(express.json());
app.use(convertRoutes);
app.use(feedRoutes);

app.listen(4100, "127.0.0.1", () => console.log("worker listening on 4100"));
