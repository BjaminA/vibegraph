import { closePool, rows } from "@parcels/data";
import { drivingOrder } from "./driving-order";
import { split, type Drop } from "./split";

/** Makes tomorrow's rounds, or those of the day given. */
async function main() {
  const day = process.argv[2] ?? new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const drops = await rows<Drop>(
    "SELECT parcel, address, lat, lon, litres FROM deliveries WHERE round IS NULL AND coalesce(wanted_on, $1) <= $1",
    [day],
  );
  for (const [n, group] of split(drops).entries()) {
    const round = `${day}-${n + 1}`;
    await rows("INSERT INTO rounds (id, day) VALUES ($1, $2)", [round, day]);
    for (const [position, drop] of drivingOrder(group).entries()) {
      await rows(
        "INSERT INTO stops (round, position, parcel, address, litres) VALUES ($1, $2, $3, $4, $5)",
        [round, position, drop.parcel, drop.address, drop.litres],
      );
      await rows("UPDATE deliveries SET round = $1 WHERE parcel = $2", [round, drop.parcel]);
    }
  }
  await closePool();
}

main();
