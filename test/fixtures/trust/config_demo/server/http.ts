// A server whose bind host and port come from the environment. The code's
// default host is every interface; the deploy writes 127.0.0.1 into .env.
import express from "express";

const app = express();
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT ?? 3542);

app.get("/health", (_req, res) => res.send("ok"));
app.listen(PORT, HOST);
