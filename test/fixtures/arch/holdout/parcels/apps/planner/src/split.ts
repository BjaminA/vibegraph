import type { Point } from "@parcels/shipment";

export interface Drop extends Point {
  parcel: string;
  address: string;
  litres: number;
}

const STOPS = 110;
const LITRES = 9000;

/** Cuts the day's drops into van loads, west to east. */
export function split(drops: Drop[]): Drop[][] {
  const groups: Drop[][] = [];
  let group: Drop[] = [];
  let litres = 0;
  for (const drop of [...drops].sort((a, b) => a.lon - b.lon)) {
    if (group.length === STOPS || litres + drop.litres > LITRES) {
      groups.push(group);
      group = [];
      litres = 0;
    }
    group.push(drop);
    litres += drop.litres;
  }
  return group.length ? [...groups, group] : groups;
}
