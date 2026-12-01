// An MCP server: a model chooses every tool's arguments.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSync } from "node:child_process";
import { pool } from "../db/pool";

const server = new McpServer({ name: "reports", version: "1.0.0" });

// destructured arguments: the shape almost every tool handler takes
server.registerTool("run_sql", { description: "run a read-only query" }, async ({ sql, limit }) => {
  const rows = await pool.query(sql);
  return { content: [{ type: "text", text: JSON.stringify(rows).slice(0, limit ?? 1000) }] };
});

// typed and destructured
server.registerTool("search_logs", { description: "grep the logs" }, async ({ pattern }: { pattern: string }) => {
  const out = execSync(`grep -r ${pattern} /var/log/app`);
  return { content: [{ type: "text", text: String(out) }] };
});

export { server };
