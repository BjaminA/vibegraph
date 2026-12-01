import { execSync } from "node:child_process";
import { identifyCaller } from "../../../lib/caller";

export async function POST(req: Request) {
  const caller = await identifyCaller(req);
  if (!caller.ok) {
    return Response.json({ error: "refused" }, { status: caller.status });
  }
  execSync("touch /tmp/op-done");
  return Response.json({ ok: true });
}
