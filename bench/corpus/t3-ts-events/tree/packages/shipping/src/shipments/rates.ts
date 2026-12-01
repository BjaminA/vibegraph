import { ValidationError } from "../../../core/src/index.ts";

/** Per zone: a base price, then a price for each started kilogram. Integer cents and grams. */
const RATES: Record<string, { baseCents: number; perKgCents: number }> = {
  domestic: { baseCents: 450, perKgCents: 120 },
  eu: { baseCents: 900, perKgCents: 300 },
  world: { baseCents: 1800, perKgCents: 750 },
};

export const ZONES = Object.keys(RATES);

export function quoteCents(zone: string, weightGrams: number): number {
  const rate = RATES[zone];
  if (!rate) throw new ValidationError(`unknown zone ${zone}; known: ${ZONES.join(", ")}`);
  if (!Number.isSafeInteger(weightGrams) || weightGrams <= 0) {
    throw new ValidationError(`weight must be a whole number of grams above zero, got ${weightGrams}`);
  }
  return rate.baseCents + Math.ceil(weightGrams / 1000) * rate.perKgCents;
}
