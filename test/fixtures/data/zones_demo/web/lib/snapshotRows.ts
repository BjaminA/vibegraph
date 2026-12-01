// A company's snapshot rows, as the accounts page shows them.
//
// The single writer is `POST /api/snapshot`, since the cache is shared.

export interface SnapshotRow { date: string; value: number }

export function latest(rows: SnapshotRow[]): SnapshotRow | null {
  return rows.length ? rows[rows.length - 1] : null;
}
