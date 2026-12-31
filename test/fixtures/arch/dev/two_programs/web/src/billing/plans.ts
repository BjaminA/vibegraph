export type Plan = "monthly" | "yearly";

const PENCE: Record<Plan, number> = { monthly: 400, yearly: 4000 };

/** What one period of a plan costs. */
export function pricePence(plan: Plan): number {
  return PENCE[plan];
}
