// One route guarded in its handler list, one open; a third calls the
// project's own gate in its body, a name only a stated rule says is a guard.
import express from "express";
import { execSync } from "node:child_process";
import { requireAuth, checkCaller } from "./auth";

const app = express();

app.get("/status", (_req, res) => {
  res.send(execSync("uptime").toString());
});

app.post("/admin/restart", requireAuth, (_req, res) => {
  execSync("systemctl restart app");
  res.send("ok");
});

app.post("/admin/flush", (req, res) => {
  if (!checkCaller(req)) return res.status(403).end();
  execSync("redis-cli flushall");
  res.send("ok");
});

app.listen(4200);
