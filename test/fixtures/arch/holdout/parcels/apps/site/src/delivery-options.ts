import { first, rows } from "@parcels/data";
import { distanceKm, type Point } from "@parcels/shipment";
import { Router, type Request, type Response } from "express";
import { escape, page } from "./page";

export const deliveryRoutes = Router();

/** The customer asks for another day. The next plan reads it. */
async function chooseDay(req: Request, res: Response) {
  await rows("UPDATE deliveries SET wanted_on = $1 WHERE parcel = $2 AND round IS NULL", [req.body.day, req.params.parcel]);
  res.redirect(303, `/parcels/${req.params.parcel}`);
}

/** Shops near the address that will keep a parcel, nearest first. */
async function showShops(req: Request, res: Response) {
  const home = await first<Point>("SELECT lat, lon FROM deliveries WHERE parcel = $1", [req.params.parcel]);
  if (!home) return res.status(404).end();
  const shops = await rows<Point & { name: string }>("SELECT name, lat, lon FROM shops WHERE open");
  const near = shops.map((s) => ({ name: s.name, km: distanceKm(home, s) })).sort((a, b) => a.km - b.km).slice(0, 5);
  res.send(page("Collect from a shop", near.map((s) => `<p>${escape(s.name)}, ${s.km.toFixed(1)} km</p>`).join("")));
}

deliveryRoutes.post("/parcels/:parcel/day", chooseDay);
deliveryRoutes.get("/parcels/:parcel/shops", showShops);
