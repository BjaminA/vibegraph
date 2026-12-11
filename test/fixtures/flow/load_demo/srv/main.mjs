#!/usr/bin/env node
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
const require = createRequire(import.meta.url);

function main(app) {
  app.use("/tool", require("./tool.cjs"));
  spawn(process.execPath, [require.resolve("./job.cjs")]);
}

main({ use() {} });
