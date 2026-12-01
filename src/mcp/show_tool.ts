// MCP `vibegraph_show` (2026-10-26, /vibegraph-control): take the open
// viewer tabs to what is being discussed (src/shared/go_target.ts), the same
// broadcast as POST /vg-navigate. A read: it moves a view, decides nothing.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { VibegraphMcpContext } from "./context.js";
import { goSpec, parseGoSpec } from "../shared/go_target.js";

export function registerShowTool(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_show",
    {
      description:
        "Take the open VibeGraph viewer tabs to a place, so the person sees what you are discussing. " +
        "target: thread:<entry point id> | inbox | plan | rules | stack | agents | direction | models | board | " +
        "map | map:<lens> | map:<lens>:<box id> | box:<box id> | rule:<id> | brief | file:<path>. " +
        "Lenses: birdseye, overview, tools, flows, payloads, trust (and config, journeys, resources, decisions). " +
        "Answers how many tabs received it (0 = none open: the person opens the viewer) and the deep link. Decides nothing.",
      inputSchema: { target: z.string().min(1).max(600).describe("Where to take the viewer, e.g. thread:app.py:main or map:flows.") },
    },
    async ({ target }) => {
      const p = parseGoSpec(target);
      if ("error" in p) return { content: [{ type: "text", text: `refused: ${p.error}` }], isError: true };
      if (!ctx.navigate) return { content: [{ type: "text", text: "this server cannot move the viewer" }], isError: true };
      const r = ctx.navigate(p.target);
      if (r.status !== 200) {
        const near = Array.isArray(r.body.near) && r.body.near.length ? ` Did you mean: ${(r.body.near as string[]).join(", ")}?` : "";
        return { content: [{ type: "text", text: `${String(r.body.error)}.${near}` }], isError: true };
      }
      const n = Number(r.body.delivered ?? 0);
      return { content: [{ type: "text", text: `${n ? `Showing ${r.body.words} in ${n} open tab${n === 1 ? "" : "s"}` : `No viewer tab is open; the link shows ${r.body.words}`}: ${r.body.deepLink} (${goSpec(p.target)})` }] };
    },
  );
}
