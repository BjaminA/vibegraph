"use client";
// The user's tab runs this: anything it decides, the user can change.
import type { Order } from "../lib/types";
import { fetchPrice } from "../lib/rpc";
import { money } from "../lib/format";
import { refundOrder } from "../app/actions";

export function Dashboard({ rows }: { rows: Order[] }) {
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.id}>
          {money(r.total)}
          <button onClick={() => fetchPrice(r.id)}>price</button>
          <button onClick={() => refundOrder(r.id)}>refund</button>
        </li>
      ))}
    </ul>
  );
}
