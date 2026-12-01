import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Pool } from "pg";

const pool = new Pool();
export const server = new McpServer({ name: "reports", version: "1.0.0" });

server.registerTool("count_orders", { description: "count orders" }, async () => {
  const r = await pool.query("SELECT count(*) FROM orders");
  return { content: [{ type: "text", text: String(r.rows[0].count) }] };
});
