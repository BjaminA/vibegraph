import type { ParcelEvent } from "@parcels/shipment";

const SITE = process.env.SITE_URL ?? "http://localhost:7002";

/** Passes a parcel's news to the public site. A failure never stops the belt. */
export async function announce(event: ParcelEvent): Promise<void> {
  try {
    await fetch(`${SITE}/parcel-events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
    });
  } catch (error) {
    console.error(`could not pass on ${event.parcel}`, error);
  }
}
