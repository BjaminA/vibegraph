// An MCP server: it runs company scripts itself, through the orchestrator.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execFileSync } from "node:child_process";

const server = new McpServer({ name: "company", version: "1.0.0" });

server.registerTool("ocr_filings", { description: "OCR a company's filings" }, async () => {
  const out = execFileSync("bash", ["orchestrators/company.sh", "accounts/run_ocr.sh"]);
  return { content: [{ type: "text", text: String(out) }] };
});

server.registerTool("list_filings", { description: "a company's filings" }, async () => {
  const out = execFileSync("bash", ["orchestrators/company.sh", "accounts/list.sh"]);
  return { content: [{ type: "text", text: String(out) }] };
});

export { server };
