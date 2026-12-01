/** The rows a snapshot holds: a non-empty list. */
export function validateRows(data: unknown): { ok: boolean; error?: string } {
  if (!Array.isArray(data)) return { ok: false, error: "data must be a list" };
  if (data.length === 0) return { ok: false, error: "data is empty" };
  return { ok: true };
}
