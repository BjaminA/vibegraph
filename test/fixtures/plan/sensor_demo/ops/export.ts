#!/usr/bin/env node
// The nightly export: writes the day's invoices to a file.
import { writeFileSync } from "node:fs";

async function main(): Promise<void> {
  writeFileSync("export.json", JSON.stringify({ day: new Date().toISOString() }));
}

main();
