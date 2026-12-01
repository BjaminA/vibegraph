// Bound to loopback: only this host can reach it.
import express from "express";
import { execSync } from "node:child_process";

const app = express();

app.post("/reindex", (_req, res) => {
  execSync("reindex --all");
  res.send("ok");
});

app.listen(4300, "127.0.0.1");
