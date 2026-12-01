#!/usr/bin/env node
// The MCP server: its tools live in tools.ts; built to build/index.js.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools";

const server = new McpServer({ name: "research", version: "1.0.0" });
registerTools(server);
await server.connect(new StdioServerTransport());
