import { settings } from "./settings";

async function post(path: string, body: unknown): Promise<any | null> {
  const reply = await fetch(`${settings.cardUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return reply.ok ? reply.json() : null;
}

/** Returns the provider's charge id, or null when the card was declined. */
export async function chargeCard(token: string, pence: number): Promise<string | null> {
  const charged = await post("/charges", { token, amount: pence, currency: "gbp" });
  return charged?.id ?? null;
}

export async function refundCard(charge: string, pence: number): Promise<void> {
  if (!(await post(`/charges/${charge}/refunds`, { amount: pence }))) {
    throw new Error(`refund of ${charge} was refused`);
  }
}
