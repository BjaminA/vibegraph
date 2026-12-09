// MCP `vibegraph_fact` (2026-12-08, PLAN-M-EXPLAIN E7): read the stated facts
// (goal, governance, topology), each with its quote and STALE where the quoted
// words left the document; or PROPOSE one, quoting a project document. A
// proposal waits for a person (`fact agree`, or the inbox); a model cannot
// agree one.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { VibegraphMcpContext } from "./context.js";
import { loadRegistry, saveRegistry, stateEntry } from "../server/stated_registry.js";
import { factInput, factLine, factState, formatFactsMd, statedFacts, type FactTopic } from "../server/stated_facts.js";

export function registerFactTool(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_fact",
    {
      description:
        "STATED FACTS the code cannot say: who the project is for (goal), who decides what (governance), which repository " +
        "deploys and where secrets live (topology). With no `text`, list them, each with its quote, its document and line, " +
        "and STALE where the quoted words have left the document. With `topic`, `text`, `doc` and `quote`, PROPOSE one: " +
        "`quote` must be the document's own words (copied, not paraphrased), or it is refused. A proposal waits for a person.",
      inputSchema: {
        topic: z.enum(["goal", "governance", "topology", "other"]).optional(),
        text: z.string().min(1).max(240).optional().describe("the fact, one sentence in your words"),
        doc: z.string().min(1).max(240).optional().describe("the project document it is quoted from, a project path"),
        quote: z.string().min(12).max(600).optional().describe("the document's own words that say it"),
      },
    },
    async (args) => {
      if (!ctx.isDirectory()) return { content: [{ type: "text", text: "facts belong to a project; this server was started on one file" }], isError: true };
      const root = ctx.resolvedPyFile();
      if (!args.text) return { content: [{ type: "text", text: formatFactsMd(statedFacts(root)) }] };
      if (!args.topic || !args.doc || !args.quote) return { content: [{ type: "text", text: "a fact needs its topic, the document and the document's own words" }], isError: true };
      const table = loadRegistry(root, "fact");
      const r0 = factInput(root, { topic: args.topic as FactTopic, text: args.text, quote: args.quote, doc: args.doc.replace(/\\/g, "/").replace(/^\.\//, "") }, undefined, table.entries.map((e) => e.id));
      if (r0.error || !r0.input) return { content: [{ type: "text", text: `refused: ${r0.error}` }], isError: true };
      const r = stateEntry(root, table, r0.input, "agent");
      if (r.error || !r.table || !r.entry) return { content: [{ type: "text", text: `refused: ${r.error}` }], isError: true };
      saveRegistry(root, r.table);
      return { content: [{ type: "text", text: `PROPOSED, waiting for a person: ${factLine({ entry: r.entry as any, state: factState(root, r0.input.what) })}` }] };
    },
  );
}
