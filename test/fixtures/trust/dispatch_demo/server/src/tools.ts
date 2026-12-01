import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export function registerTools(server: McpServer) {
  server.registerTool("risk_snapshot", { description: "a risk summary" }, async () => ({ content: [{ type: "text", text: "risk" }] }));
  server.registerTool("company_overview", { description: "an overview" }, async () => ({ content: [{ type: "text", text: "overview" }] }));
  server.registerTool("swot_stage", { description: "one SWOT stage" }, async () => ({ content: [{ type: "text", text: "swot" }] }));
}
