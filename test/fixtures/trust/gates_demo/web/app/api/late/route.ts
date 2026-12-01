import { execSync } from "node:child_process";
import { identifyCaller } from "../../../lib/caller";

// The work runs before the check: the check guards nothing.
export async function POST(req: Request) {
  execSync("touch /tmp/late-done");
  const caller = await identifyCaller(req);
  if (!caller.ok) return Response.json({ error: "refused" }, { status: caller.status });
  return Response.json({ ok: true });
}
