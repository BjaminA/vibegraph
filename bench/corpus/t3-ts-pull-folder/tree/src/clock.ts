// The time, passed in. Code that needs "now" takes a Clock so a test can fix it.

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

/** A clock that always reads `iso`. */
export function fixedClock(iso: string): Clock {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) throw new RangeError(`not a time: ${iso}`);
  return { now: () => new Date(at.getTime()) };
}

/** `days` after `from`, as an ISO string. */
export function addDays(from: Date, days: number): string {
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}
