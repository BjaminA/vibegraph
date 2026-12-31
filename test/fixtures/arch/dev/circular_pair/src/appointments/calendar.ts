import { freeSlots } from "./slots";

export interface Hours {
  opens: number;
  closes: number;
}

const WEEKDAY: Hours = { opens: 9, closes: 18 };
const SATURDAY: Hours = { opens: 9, closes: 12 };
const DAYS_TO_SEARCH = 21;

/** Moves an ISO date by a number of days. */
export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** The hours the practice is open on a day, or null when it is shut. */
export function openingHours(day: string): Hours | null {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 0) return null;
  return weekday === 6 ? SATURDAY : WEEKDAY;
}

/** The last day before this one on which the practice is open. */
export function previousOpenDay(day: string): string {
  let earlier = addDays(day, -1);
  while (!openingHours(earlier)) earlier = addDays(earlier, -1);
  return earlier;
}

/** The first day after this one on which the vet can see somebody. */
export async function nextDayWithSpace(vet: string, after: string): Promise<string | null> {
  for (let i = 1; i <= DAYS_TO_SEARCH; i++) {
    const day = addDays(after, i);
    const slots = await freeSlots(vet, day);
    if (slots.length) return day;
  }
  return null;
}
