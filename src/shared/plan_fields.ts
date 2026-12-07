// Plan field helpers (2026-12-04, plan feedback 5, 6, 8), apart from
// plan_types.ts to keep that file under 500 lines; plan_types re-exports them.

/** The length limits of a plan item's fields, in one table: the validator
 *  reads them, every refusal names its limit, and `plan --help` prints them. */
export const PLAN_FIELD_LIMITS = {
  id: 80, label: 80, at: 120, host: 120, runsAs: 80, protocol: 40, zone: 60, carryKey: 60, carries: 16,
  step: 80, entry: 40, entryPoint: 200, ruleText: 240, why: 240, about: 80, files: 120, groundedIn: 400, usedBy: 12,
} as const;

/** The planned items a rule or a question is about: one id, or several. */
export function aboutIds(x: { about?: string | string[] } | null | undefined): string[] {
  const a = x?.about;
  return Array.isArray(a) ? a.filter((s) => typeof s === "string" && s) : typeof a === "string" && a ? [a] : [];
}

/** A primary step that names where it happens:
 *  `@p-wave:policy allows publish-post` happens on planned item `p-wave`. */
export function stepPlace(step: string): { at: string; text: string } | null {
  const m = /^@([\w.\-/]+):\s*(.+)$/.exec(step.trim());
  return m ? { at: m[1], text: m[2].trim() } : null;
}
