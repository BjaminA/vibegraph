// MCP `vibegraph_plan_scope` (2026-10-27, PLAN-M-PLANFLOW C1): read the plan
// scope, or PROPOSE a line or an edit to it. The scope is agreed by a person
// before a roadmap is drafted; an agent's line always waits for them.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { VibegraphMcpContext } from "./context.js";

export function registerPlanScopeTool(server: McpServer, ctx: VibegraphMcpContext): void {
  server.registerTool(
    "vibegraph_plan_scope",
    {
      description:
        "The PLAN SCOPE: what this work builds (in), what it does not (out), what done means (done-when) and what it " +
        "assumes. A roadmap is drafted only once a person has agreed it. With no `text`, read it (each line, who agreed it, " +
        "what it cites). With `kind` + `text`, PROPOSE a line; with `id` + `text`, PROPOSE a new wording of a line; `plan` " +
        "names the planned items (plan ids) a line is about. Everything you write here waits for the person: you cannot " +
        "agree or drop a line. Keep lines short and checkable, and put what nothing establishes yet under assumes.",
      inputSchema: {
        kind: z.enum(["in", "out", "done-when", "assumes"]).optional().describe("the kind of line to propose"),
        text: z.string().min(1).max(200).optional().describe("the line, one sentence"),
        id: z.string().regex(/^s\d{1,4}$/).optional().describe("a line to reword, e.g. s3"),
        plan: z.array(z.string().max(80)).max(8).optional().describe("planned item ids the line is about"),
      },
    },
    async (args) => {
      if (!ctx.planScope) return { content: [{ type: "text", text: "this server has no plan scope" }], isError: true };
      if (args.text && !args.id && !args.kind) return { content: [{ type: "text", text: "a new line needs its kind: in, out, done-when or assumes" }], isError: true };
      const r = ctx.planScope(args);
      if (r.error) return { content: [{ type: "text", text: r.error }], isError: true };
      return { content: [{ type: "text", text: r.text }] };
    },
  );
}
