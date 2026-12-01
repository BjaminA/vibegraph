#!/usr/bin/env node
// Starts the nightly export.
import { fork } from "node:child_process";

async function main(): Promise<void> {
  fork("ops/export.ts", []);
}

main();
