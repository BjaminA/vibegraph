import { distanceKm, type Point } from "@parcels/shipment";

const DEPOT: Point = { lat: 52.41, lon: -1.78 };

/** Always drives to the nearest drop not yet visited, starting at the depot. */
export function drivingOrder<T extends Point>(drops: T[]): T[] {
  const left = [...drops];
  const order: T[] = [];
  let here: Point = DEPOT;
  while (left.length) {
    let nearest = 0;
    for (let i = 1; i < left.length; i++) {
      if (distanceKm(here, left[i]) < distanceKm(here, left[nearest])) nearest = i;
    }
    const [next] = left.splice(nearest, 1);
    order.push(next);
    here = next;
  }
  return order;
}
