// MCP `vibegraph_roadmap` and `vibegraph_build_stage` (2026-10-27,
// PLAN-M-PLANFLOW C5, src/server/roadmap_console.ts): the roadmap read from a
// conversation, and a stage prepared for the person to start. Neither starts
// a build.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { VibegraphMcpContext } from "./context.js";

export function registerRoadmapTools(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_roadmap",
    {
      description:
        "The roadmap: every stage in order with its status, who builds it (the Python builder or a Claude Code session, and why), " +
        "what it builds and needs, and the zero-token roadmap check's warnings. A read.",
      inputSchema: {},
    },
    async () => {
      const r = ctx.roadmap?.();
      if (!r) return { content: [{ type: "text", text: "this server has no roadmap" }], isError: true };
      return { content: [{ type: "text", text: r.text }], ...(r.error ? { isError: true } : {}) };
    },
  );
  server.registerTool(
    "vibegraph_build_stage",
    {
      description:
        "Prepare one roadmap stage for building. A Claude Code stage opens in the Agent Manager with its task written; a Python " +
        "stage opens the roadmap panel. It starts NOTHING: the person presses Start or Run roadmap. Refused for a stage already built, " +
        "being built, waiting on another, or a roadmap not yet approved.",
      inputSchema: { stage: z.string().min(1).max(64).describe("The stage id, as vibegraph_roadmap lists it.") },
    },
    async ({ stage }) => {
      const r = ctx.buildStage?.(stage);
      if (!r) return { content: [{ type: "text", text: "this server cannot prepare a stage" }], isError: true };
      return "error" in r ? { content: [{ type: "text", text: `refused: ${r.error}` }], isError: true } : { content: [{ type: "text", text: r.text }] };
    },
  );
}
