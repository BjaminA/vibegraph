// MCP `vibegraph_explain_project` (2026-12-08, PLAN-M-EXPLAIN E8): the Explain
// page, how this project is set up, for a session that has not seen the code.
// The census before E1 found no overview tool on MCP (only one node's
// explanation). Same builder as the CLI (`vibegraph explain`), the export
// (explain.md) and the app's Explain panel, so the four cannot disagree. Read
// only; no model.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { VibegraphMcpContext } from "./context.js";
import { explainMarkdown } from "../server/explain_page.js";

export function registerExplainTool(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_explain_project",
    {
      description:
        "HOW THIS PROJECT IS SET UP, one page in nine sections: what it is for, the system map (places and hops), where " +
        "each part runs, the subsystems by folder, schedules, model calls, who decides what, live state, and what is " +
        "planned. Every line says its kind (DERIVED read from the code, STATED said or agreed by a person, PLANNED the " +
        "plan, OBSERVED a dated check, PROPOSED waiting for a person) and where it comes from; STALE / GONE / OLD in " +
        "brackets when its source moved on. Written with no model. Read it before describing the project's architecture. " +
        "`subsystem` narrows it to one top folder (an unknown one lists the real ones). For one node, use " +
        "vibegraph_explain_node.",
      inputSchema: {
        subsystem: z.string().min(1).max(256).optional().describe("a top folder, e.g. 'app' or 'deploy/'"),
      },
    },
    async (args) => {
      const r = ctx.explainPage(args.subsystem);
      if (!r.page) return { content: [{ type: "text", text: r.error ?? "no page" }], isError: true };
      return { content: [{ type: "text", text: explainMarkdown(r.page) }] };
    },
  );
}
