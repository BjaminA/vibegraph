import { rows } from "@parcels/data";
import { addEvent } from "@parcels/shipment";
import { Router, type Request, type Response } from "express";
import { announce } from "./announce";
import { fits, vanFor } from "./vans";

export const loadingRoutes = Router();

const DEPOT = process.env.DEPOT_NAME ?? "Northfield";

const stopsOf = (round: string) =>
  rows("SELECT parcel, address, position, litres FROM stops WHERE round = $1 ORDER BY position", [round]);

/** The stops of a round in driving order, for the loader's screen. */
async function showRound(req: Request, res: Response) {
  res.json(await stopsOf(req.params.round));
}

/** Gives a round to a van that can carry it. */
async function assignVan(req: Request, res: Response) {
  const van = await vanFor(req.body.van);
  const stops = await stopsOf(req.params.round);
  if (!van || !fits(van, stops)) return res.status(409).json({ error: "too much for this van" });
  await rows("UPDATE rounds SET van = $1 WHERE id = $2", [van.plate, req.params.round]);
  res.status(204).end();
}

/** The van leaves: every parcel on the round is now out for delivery. */
async function sendOut(req: Request, res: Response) {
  await rows("UPDATE rounds SET left_at = now() WHERE id = $1", [req.params.round]);
  for (const stop of await stopsOf(req.params.round)) {
    await announce(await addEvent(stop.parcel, "on-van", DEPOT));
  }
  res.status(204).end();
}

loadingRoutes.get("/rounds/:round", showRound);
loadingRoutes.put("/rounds/:round/van", assignVan);
loadingRoutes.post("/rounds/:round/departure", sendOut);
