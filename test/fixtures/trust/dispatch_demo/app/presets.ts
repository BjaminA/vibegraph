#!/usr/bin/env node
// Presets: the tool each stage calls is written in a config table.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export const PRESETS = [
  { label: "Risk", tool: "risk_snapshot" },
  { label: "Overview", tool: "company_overview" },
];

async function runStage(client: Client, stage: { label: string; tool: string }) {
  return client.callTool({ name: stage.tool, arguments: {} });
}

async function main() {
  const client = new Client({ name: "presets", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: "node", args: ["server/build/index.js"] }));
  for (const stage of PRESETS) await runStage(client, stage);
}

main();
