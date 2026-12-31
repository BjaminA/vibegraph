import { query } from "../util/postgres";

export interface MonthTotal {
  net: number;
  month: number;
}

/** Sums the invoices issued in each month of a year. */
export async function monthlyTotals(year: number): Promise<MonthTotal[]> {
  return query(
    "SELECT extract(month FROM issued_at) AS month, sum(net) AS net FROM invoices WHERE extract(year FROM issued_at) = $1 GROUP BY 1 ORDER BY 1",
    [year],
  );
}
