// Web tools a model calls. The first requests whatever URL the model chose
// (it can reach the LAN, or carry data out in the query string); the second
// checks the URL first.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { isPublicUrl } from "./net";

const server = new McpServer({ name: "web", version: "1.0.0" });

server.registerTool("fetch_page", { description: "fetch a page" }, async ({ url }) => {
  const res = await fetch(url);
  return { content: [{ type: "text", text: await res.text() }] };
});

server.registerTool("fetch_checked", { description: "fetch a public page" }, async ({ url }) => {
  if (!isPublicUrl(url)) throw new Error("only public addresses");
  const res = await fetch(url);
  return { content: [{ type: "text", text: await res.text() }] };
});

// the origin is a constant the caller cannot reach; only a path segment is theirs
const API_BASE = process.env.API_BASE ?? "https://api.example.com";
server.registerTool("fetch_slug", { description: "an article by slug" }, async ({ slug }) => {
  const res = await fetch(`${API_BASE}/articles/${encodeURIComponent(slug)}`);
  return { content: [{ type: "text", text: await res.text() }] };
});

// the base itself is the model's
server.registerTool("fetch_info", { description: "a site's info page" }, async ({ site }) => {
  const res = await fetch(`${site}/info`);
  return { content: [{ type: "text", text: await res.text() }] };
});

export { server };
