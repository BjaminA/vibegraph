import { tellOfMove } from "./notices";
import { all, change, one } from "./store";

export interface Show {
  id: number;
  title: string;
  startsAt: string;
}

export function listShows(from: Date): Show[] {
  return all<Show>("SELECT id, title, starts_at AS startsAt FROM shows WHERE starts_at >= ? ORDER BY starts_at", from.toISOString());
}

export function getShow(id: number): Show | undefined {
  return one<Show>("SELECT id, title, starts_at AS startsAt FROM shows WHERE id = ?", id);
}

export function createShow(title: string, startsAt: Date, stallsPence: number, circlePence: number): number {
  const row = one<{ id: number }>(
    "INSERT INTO shows (title, starts_at, stalls_pence, circle_pence) VALUES (?, ?, ?, ?) RETURNING id",
    title, startsAt.toISOString(), stallsPence, circlePence,
  );
  return row!.id;
}

/** Moves a show to another date. Returns how many buyers were told. */
export async function moveTo(id: number, startsAt: Date): Promise<number> {
  const show = getShow(id);
  if (!show) return 0;
  change("UPDATE shows SET starts_at = ? WHERE id = ?", startsAt.toISOString(), id);
  return tellOfMove(show, startsAt);
}
