import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { buildSnapshot } from "./build";
import { financials } from "./financials";
import { controllers, upsertCompany } from "./db";

const server = new McpServer({ name: "company", version: "1.0.0" });
const env = { cacheRoot: process.env.CACHE_ROOT ?? "output_cache" };

server.registerTool("build_snapshot", { description: "rebuild a snapshot", inputSchema: { cn: z.string().regex(/^\d{8}$/) } }, async ({ cn }) => {
  await upsertCompany(cn, "unknown");
  return { content: [{ type: "text", text: await buildSnapshot(env, cn) }] };
});

server.registerTool("financials", { description: "a balance sheet", inputSchema: { cn: z.string().regex(/^\d{8}$/) } }, async ({ cn }) => {
  const values = await financials(env.cacheRoot, cn);
  const who = await controllers(cn);
  return { content: [{ type: "text", text: JSON.stringify({ values, who }) }] };
});

export { server };
