import type { Metadata } from "next";
import { Dashboard } from "../components/Dashboard";
import { Leaky } from "../components/Leaky";
import { listOrders } from "../lib/db";
import { money } from "../lib/format";

export const metadata: Metadata = { title: "Orders" };

/** A server component: it reads the database, then hands the rows to the browser. */
export default async function OrdersPage() {
  const rows = await listOrders();
  return (
    <main>
      <h1>{money(rows.length)}</h1>
      <Dashboard rows={rows} />
      <Leaky />
    </main>
  );
}
