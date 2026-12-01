// Keyed by the verified identity: each caller has their own notes.
import { gateRequest } from "../../lib/gate";

const notes = new Map<string, string[]>();

export async function POST(req: Request) {
  const gate = await gateRequest(req);
  if (!gate.ok) return new Response("signed out", { status: 401 });
  const { text } = await req.json();
  const mine = notes.get(gate.email) ?? [];
  mine.push(text);
  notes.set(gate.email, mine);
  return Response.json({ mine });
}
