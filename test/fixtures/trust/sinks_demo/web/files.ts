// Paths and redirects a client chooses. `path.basename` makes a name safe to
// open, and does nothing for a shell.
import express from "express";
import path from "node:path";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const app = express();
const DIR = "/srv/files";

app.get("/raw/:name", (req, res) => {
  res.sendFile(req.params.name);
});

app.get("/safe/:file", (req, res) => {
  const base = path.basename(req.params.file);
  res.send(readFileSync(path.join(DIR, base), "utf-8"));
  execSync("touch " + base);
});

app.get("/go", (req, res) => {
  res.redirect(req.query.next as string);
});

app.listen(8090);
