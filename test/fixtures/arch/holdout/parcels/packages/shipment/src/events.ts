import { rows } from "@parcels/data";

export type Step = "arrived" | "on-van" | "delivered" | "damaged";

export interface ParcelEvent {
  parcel: string;
  step: Step;
  place: string;
  at: string;
}

const WORDS: Record<Step, string> = {
  arrived: "Your parcel has reached",
  "on-van": "Your parcel is out for delivery from",
  delivered: "Your parcel was delivered to",
  damaged: "Your parcel was damaged at",
};

export const wording = (event: ParcelEvent): string => `${WORDS[event.step]} ${event.place}`;

export async function addEvent(parcel: string, step: Step, place: string): Promise<ParcelEvent> {
  const [event] = await rows<ParcelEvent>(
    "INSERT INTO parcel_events (parcel, step, place, at) VALUES ($1, $2, $3, now()) RETURNING parcel, step, place, at",
    [parcel, step, place],
  );
  return event;
}

export function eventsFor(parcel: string): Promise<ParcelEvent[]> {
  return rows<ParcelEvent>("SELECT parcel, step, place, at FROM parcel_events WHERE parcel = $1 ORDER BY at", [parcel]);
}
