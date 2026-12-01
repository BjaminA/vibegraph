// A chat route: it checks who is calling, then keys the conversation by a
// field the client sends, which defaults to "default", so every caller who
// sends none shares one conversation.
import { gateRequest } from "../../lib/gate";

const conversations = new Map<string, string[]>();

export async function POST(req: Request) {
  const gate = await gateRequest(req);
  if (!gate.ok) return new Response("signed out", { status: 401 });
  const { sessionId = "default", message } = await req.json();
  const history = conversations.get(sessionId) ?? [];
  history.push(message);
  conversations.set(sessionId, history);
  return Response.json({ history });
}
