import type { Plan } from "./plans";

/** The date the next payment is taken, as "YYYY-MM-DD". */
export function nextRenewal(from: Date, plan: Plan): string {
  const date = new Date(from);
  if (plan === "yearly") date.setUTCFullYear(date.getUTCFullYear() + 1);
  else date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
}
