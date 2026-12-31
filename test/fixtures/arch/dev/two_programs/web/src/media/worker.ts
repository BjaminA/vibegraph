import { logEvent } from "../log";

/** Asks the worker to turn a recording into the files listeners download. */
export async function requestConversion(id: number): Promise<void> {
  const reply = await fetch("http://localhost:4100/conversions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  logEvent("conversion_requested", { id, ok: reply.ok });
}

/** Asks the worker to write a show's feed again. */
export async function requestFeed(show: number): Promise<void> {
  const reply = await fetch("http://localhost:4100/feeds", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ show }),
  });
  logEvent("feed_requested", { show, ok: reply.ok });
}
