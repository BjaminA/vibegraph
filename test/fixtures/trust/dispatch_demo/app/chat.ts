#!/usr/bin/env node
// An agent loop: the model chooses which tool to call.
import OpenAI from "openai";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const openai = new OpenAI();
const transport = new StdioClientTransport({ command: "node", args: ["server/build/index.js"] });
const client = new Client({ name: "chat", version: "1.0.0" });

async function main() {
  await client.connect(transport);
  const res = await openai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "hi" }] });
  for (const call of res.choices[0].message.tool_calls ?? []) {
    await client.callTool({ name: call.function.name, arguments: JSON.parse(call.function.arguments) });
  }
}

main();
