// An inline route: the handler is an arrow, so no discovered entry point
// names it; the request is still the client's. `req.hostname` is in no
// value pattern: only the route row makes `req` a source.
import express from "express";
import { exec } from "node:child_process";

const app = express();

app.get("/ping", (req, res) => {
  const host = req.hostname;
  exec("ping -c 1 " + host, () => res.send("ok"));
});

app.listen(8082);
