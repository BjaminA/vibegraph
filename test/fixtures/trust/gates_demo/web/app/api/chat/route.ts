import { execSync } from "node:child_process";
import { gateMessage, isAdmin } from "../../../lib/gate";

export async function POST(req: Request): Promise<Response> {
  return gated(req);
}

export async function DELETE(req: Request) {
  if (!(await isAdmin(req))) return new Response("no", { status: 403 });
  execSync("rm -f /tmp/chat-log");
  return new Response("cleared");
}

async function gated(req: Request): Promise<Response> {
  const raw = await req.text();
  const gate = await gateMessage(raw);
  if (!gate.ok) {
    return Response.json({ error: "sign in" }, { status: gate.status });
  }
  execSync("echo turn >> /tmp/chat-log");
  return Response.json({ ok: true });
}
