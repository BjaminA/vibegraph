#!/usr/bin/env node
import { spawnSync } from "node:child_process";

const JOB = "build.mjs";

function runJob(job) {
  spawnSync("node", [`scripts/${job}`], { stdio: "inherit" });
}

function main() {
  runJob(JOB);
  spawnSync("node", ["scripts/" + JOB], { stdio: "inherit" });
}

main();
