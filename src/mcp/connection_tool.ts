// MCP `vibegraph_connection` (2026-12-09): read the stated connection facts,
// or PROPOSE one: what one map edge carries that the code cannot show (the
// page's origin is TLS, a client authenticates), quoted from a project
// document. A proposal waits for a person (`connection agree`, or the inbox).
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as fs from "fs";
import * as path from "path";
import type { VibegraphMcpContext } from "./context.js";
import { loadRegistry, saveRegistry, stateEntry } from "../server/stated_registry.js";
import { CONNECTIONS, connectionFacts, connectionLine, type ConnectionWhat } from "../server/connection_facts.js";
import { factState, findQuote } from "../server/stated_facts.js";

export function registerConnectionTool(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_connection",
    {
      description:
        "STATED CONNECTION FACTS: what one edge of the architecture map carries that the code cannot show, e.g. the page is served " +
        "over HTTPS, or a platform client authenticates. With no `from`, list them (STALE where the quote left its document). " +
        "With `from`, `to` (box ids as vibegraph_architecture gives them), `channel`, `value`, `text`, `doc` and `quote`, PROPOSE " +
        "one; the quote must be the document's own words. A stated value fills a channel the code leaves unknown; where the code " +
        "disagrees, both are shown. A proposal waits for a person.",
      inputSchema: {
        from: z.string().min(3).max(200).optional(),
        to: z.string().min(3).max(200).optional(),
        channel: z.enum(["protection", "checks"]).optional(),
        value: z.enum(["none", "tls", "mtls", "auth", "credential", "policy", "schema", "allowlist", "handshake"]).optional(),
        text: z.string().min(1).max(240).optional(),
        doc: z.string().min(1).max(240).optional(),
        quote: z.string().min(12).max(600).optional(),
      },
    },
    async (args) => {
      if (!ctx.isDirectory()) return { content: [{ type: "text", text: "connection facts belong to a project; this server was started on one file" }], isError: true };
      const root = ctx.resolvedPyFile();
      if (!args.from) {
        const all = connectionFacts(root);
        return { content: [{ type: "text", text: all.length ? all.map((f) => `- ${connectionLine(f)}`).join("\n") : "No connection facts are stated." }] };
      }
      if (!args.to || !args.channel || !args.value || !args.text || !args.doc || !args.quote) return { content: [{ type: "text", text: "a connection fact needs from, to, channel, value, text, doc and quote" }], isError: true };
      const doc = args.doc.replace(/\\/g, "/").replace(/^\.\//, "");
      const what = { from: args.from, to: args.to, channel: args.channel, value: args.value, text: args.text.trim(), quote: args.quote.trim(), doc } as ConnectionWhat;
      const bad = CONNECTIONS.validateWhat(what);
      if (bad) return { content: [{ type: "text", text: `refused: ${bad}` }], isError: true };
      let line: number | null = null;
      try { line = findQuote(fs.readFileSync(path.join(root, doc), "utf8"), what.quote); } catch { return { content: [{ type: "text", text: `refused: ${doc} is not a file in the project` }], isError: true }; }
      if (!line) return { content: [{ type: "text", text: `refused: the quote is not in ${doc}: quote the document's own words` }], isError: true };
      const table = loadRegistry<ConnectionWhat>(root, "connection");
      let n = 1;
      while (table.entries.some((e) => e.id === `conn-${n}`)) n++;
      const r = stateEntry(root, table, { id: `conn-${n}`, what, cite: [`${doc}:${line}`] }, "agent");
      if (r.error || !r.table || !r.entry) return { content: [{ type: "text", text: `refused: ${r.error}` }], isError: true };
      saveRegistry(root, r.table);
      return { content: [{ type: "text", text: `PROPOSED, waiting for a person: ${connectionLine({ entry: r.entry as never, state: factState(root, what as never) })}` }] };
    },
  );
}
