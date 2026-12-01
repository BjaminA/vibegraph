import { createHmac } from "node:crypto";
import type { Clock } from "./clock.ts";
import type { EventPayload } from "./emit.ts";
import type { Logger } from "./logger.ts";

export interface Subscriber {
  name: string;
  url: string;
  secret: string;
}

export type Send = (url: string, body: string, headers: Record<string, string>) => Promise<{ status: number }>;

export interface DeliveryOptions {
  subscribers: readonly Subscriber[];
  send: Send;
  logger: Logger;
  clock: Clock;
}

export const httpSend: Send = async (url, body, headers) => {
  const res = await fetch(url, { method: "POST", body, headers });
  return { status: res.status };
};

export function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

/** Posts one event to every subscriber, signed with the subscriber's secret. */
export async function deliver(opts: DeliveryOptions, name: string, payload: EventPayload): Promise<void> {
  const body = JSON.stringify({ type: name, occurredAt: opts.clock.now().toISOString(), data: payload });
  await Promise.all(
    opts.subscribers.map(async (s) => {
      const headers = { "content-type": "application/json", "x-signature": sign(s.secret, body) };
      try {
        const { status } = await opts.send(s.url, body, headers);
        if (status >= 300) opts.logger.warn("delivery refused", { subscriber: s.name, type: name, status });
      } catch (e) {
        opts.logger.error("delivery failed", { subscriber: s.name, type: name, error: String(e) });
      }
    }),
  );
}

/** `ledger=https://…,crm=https://…`; each subscriber's secret is in `<SERVICE>_SECRET_<NAME>`. */
export function parseSubscribers(list: string | undefined, env: Record<string, string | undefined>, prefix: string): Subscriber[] {
  if (!list) return [];
  return list
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [name, url] = item.split("=", 2);
      return { name, url, secret: env[`${prefix}_SECRET_${name.toUpperCase()}`] ?? "" };
    });
}
