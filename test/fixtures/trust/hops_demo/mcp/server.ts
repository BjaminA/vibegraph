// An MCP server: a model writes every tool's arguments.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { execSync } from "node:child_process";

const server = new McpServer({ name: "docs", version: "1.0.0" });

// pinned by its schema: eight digits, nothing else
server.registerTool("extract_filing", {
  description: "extract the text of one filing by its eight-digit number",
  inputSchema: { number: z.string().regex(/^\d{8}$/).describe("the filing number") },
}, async ({ number }) => {
  const text = execSync(`pdftotext /srv/filings/${number}.pdf -`);
  return { content: [{ type: "text", text: String(text) }] };
});

// pinned to an enum, the older `.tool(name, description, schema, handler)` form
server.tool("lookup_region", "look one region up", { region: z.enum(["north", "south"]) }, async ({ region }) => {
  const out = execSync(`grep ${region} /srv/regions.txt`);
  return { content: [{ type: "text", text: String(out) }] };
});

// not pinned: any string reaches the shell
server.registerTool("convert", {
  description: "convert a file to text",
  inputSchema: { file: z.string().describe("a path") },
}, async ({ file }) => {
  const text = execSync(`pdftotext ${file} -`);
  return { content: [{ type: "text", text: String(text) }] };
});

export { server };
