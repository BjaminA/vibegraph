import { query } from "../support/db";
import { openingHours } from "./calendar";

const MINUTES = 20;

/** Every start time in a vet's day that nobody has taken, as "HH:MM". */
export async function freeSlots(vet: string, day: string): Promise<string[]> {
  const hours = openingHours(day);
  if (!hours) return [];
  const rows = await query("SELECT starts_at FROM visits WHERE vet = $1 AND day = $2 AND cancelled_at IS NULL", [vet, day]);
  const taken = new Set(rows.map((r) => r.starts_at));
  const times: string[] = [];
  for (let minute = hours.opens * 60; minute < hours.closes * 60; minute += MINUTES) {
    const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    if (!taken.has(time)) times.push(time);
  }
  return times;
}
