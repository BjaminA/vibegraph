import express from "express";
import { execSync } from "node:child_process";
import { checkAccess } from "./access";

const app = express();

app.post("/flush", (req, res) => {
  const ok = checkAccess(req);
  if (!ok) return res.status(403).end();
  execSync("redis-cli flushall");
  res.send("flushed");
});

app.get("/health", (_req, res) => {
  res.send(execSync("uptime").toString());
});

app.listen(4300);
