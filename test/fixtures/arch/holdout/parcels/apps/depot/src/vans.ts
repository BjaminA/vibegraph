import { first } from "@parcels/data";

export interface Van {
  plate: string;
  litres: number;
  maxStops: number;
}

export function vanFor(plate: string): Promise<Van | undefined> {
  return first<Van>('SELECT plate, litres, max_stops AS "maxStops" FROM vans WHERE plate = $1 AND off_road = false', [plate]);
}

export function fits(van: Van, stops: { litres: number }[]): boolean {
  const total = stops.reduce((sum, stop) => sum + stop.litres, 0);
  return stops.length <= van.maxStops && total <= van.litres * 0.9;
}
