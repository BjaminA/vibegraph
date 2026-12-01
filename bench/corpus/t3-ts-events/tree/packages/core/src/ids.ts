import { randomUUID } from "node:crypto";

/** Where a new record's id comes from: `<prefix>_<unique part>`. */
export interface IdSource {
  next(prefix: string): string;
}

export function randomIds(): IdSource {
  return { next: (prefix) => `${prefix}_${randomUUID().replaceAll("-", "")}` };
}

/** `inv_1`, `inv_2`, … one counter per prefix. For tests. */
export function sequentialIds(): IdSource {
  const counters = new Map<string, number>();
  return {
    next: (prefix) => {
      const n = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, n);
      return `${prefix}_${n}`;
    },
  };
}
