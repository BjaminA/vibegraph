// Every route passes the authentication middleware mounted first.
import express from "express";
import { execSync } from "node:child_process";
import { requireAuth } from "./auth";

const app = express();
app.use(requireAuth);

app.post("/rebuild", (_req, res) => {
  execSync("make build");
  res.send("ok");
});

app.listen(4100);
