/** Where a command gets the current time. Tests hand it a fixed clock. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export function fixedClock(at: Date): Clock {
  const ms = at.getTime();
  return { now: () => new Date(ms) };
}

export const DAY_MS = 24 * 60 * 60 * 1000;
