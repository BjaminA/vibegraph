// MCP `vibegraph_observe` (2026-12-08, PLAN-M-EXPLAIN E6): read the dated
// observations of a live system, or record one. A session that checked a
// running system leaves what it ran and what came back; the record is the
// model's, dated, and OLD past its lifetime. Removing one is a person's step
// (CLI only).
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as path from "path";
import type { VibegraphMcpContext } from "./context.js";
import { formatObservedMd, loadObserved, observationLine, recordObservation, saveObserved } from "../server/observed_store.js";

export function registerObserveTool(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_observe",
    {
      description:
        "LIVE STATE, observed: what a check of a running system returned, with when. With no `fact`, list every " +
        "observation with its age (OLD past its lifetime, never read as current). With `fact`, `command` and `result`, " +
        "RECORD one you have just made yourself: the command you ran and what came back, in one line each. Record only " +
        "what you ran and saw; leave credentials out (the file is committed and a credential-shaped line is refused). " +
        "`about` names a map item (a box or edge id, or a plan boundary id) so the map can show it; `lifetime` (12h, 7d, 2w; " +
        "default 7d) is how long the answer may be read as current.",
      inputSchema: {
        fact: z.string().min(1).max(200).optional().describe("what holds, one sentence: 'the portal answers on 42932'"),
        command: z.string().min(1).max(300).optional().describe("the command you ran"),
        result: z.string().min(1).max(300).optional().describe("what came back, summarised: 'HTTP 200 in 80 ms'"),
        lifetime: z.string().regex(/^\d{1,4}\s*[hdw]$/).optional().describe("how long it may be read as current: 12h, 7d, 2w"),
        about: z.string().min(1).max(160).optional().describe("a map item id or plan boundary id it is about"),
      },
    },
    async (args) => {
      if (!ctx.isDirectory()) return { content: [{ type: "text", text: "observations belong to a project; this server was started on one file" }], isError: true };
      const root = ctx.resolvedPyFile();
      const file = loadObserved(root);
      if (!args.fact) return { content: [{ type: "text", text: formatObservedMd(file) }] };
      if (!args.command || !args.result) return { content: [{ type: "text", text: "a record needs the command you ran and what came back" }], isError: true };
      const r = recordObservation(file, { fact: args.fact, command: args.command, result: args.result, lifetime: args.lifetime, about: args.about }, { by: "agent", via: "mcp" });
      if ("error" in r) return { content: [{ type: "text", text: `refused: ${r.error}` }], isError: true };
      saveObserved(path.resolve(root), r.file);
      return { content: [{ type: "text", text: `recorded ${observationLine(r.observation)}` }] };
    },
  );
}
