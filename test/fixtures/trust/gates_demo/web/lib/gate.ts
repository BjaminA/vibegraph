// A gate whose own definition spells no status: it forwards what a guard the
// name table knows answers.
import { requireSignedRequest } from "./signed";

export async function gateMessage(raw: string): Promise<{ ok: boolean; status: number }> {
  const writer = await requireSignedRequest(raw);
  if (!writer.ok) return { ok: false, status: writer.status };
  return { ok: true, status: 200 };
}

export async function isAdmin(req: Request): Promise<boolean> {
  return req.headers.get("x-role") === "admin";
}
