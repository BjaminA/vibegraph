const WEEKS_TO_HOLD = 3;

/** True when the shelf holds less than three weeks' use. */
export function needsReorder(packs: number, weeklyUse: number): boolean {
  return packs < weeklyUse * WEEKS_TO_HOLD;
}
