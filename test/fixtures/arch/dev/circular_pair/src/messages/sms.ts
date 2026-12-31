import { query } from "../support/db";
import { logEvent } from "../support/log";

const GATEWAY = process.env.SMS_GATEWAY ?? "http://localhost:9100";

/** Texts an owner unless they have opted out. True when the gateway took it. */
export async function sendText(owner: number, body: string): Promise<boolean> {
  const rows = await query("SELECT mobile FROM owners WHERE id = $1 AND texts_allowed", [owner]);
  if (!rows.length) return false;
  const reply = await fetch(`${GATEWAY}/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to: rows[0].mobile, body }),
  });
  logEvent("text_sent", { owner, ok: reply.ok });
  return reply.ok;
}
