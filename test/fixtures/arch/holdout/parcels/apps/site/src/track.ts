import { rows } from "@parcels/data";
import { eventsFor, isTrackingNumber, wording } from "@parcels/shipment";
import { Router, type Request, type Response } from "express";
import { tellFollowers } from "./followers";
import { escape, page } from "./page";

export const trackRoutes = Router();

/** The page behind the link in every dispatch email. */
async function showParcel(req: Request, res: Response) {
  const { parcel } = req.params;
  if (!isTrackingNumber(parcel)) return res.status(404).send(page("Not found", "<p>Check the number on your label.</p>"));
  const events = await eventsFor(parcel);
  const lines = events.map((e) => `<li>${escape(wording(e))} (${new Date(e.at).toUTCString()})</li>`);
  res.send(page(`Parcel ${parcel}`, `<ol>${lines.join("")}</ol>`));
}

/** Signs an address up for news of one parcel. */
async function followParcel(req: Request, res: Response) {
  await rows("INSERT INTO followers (parcel, email) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.params.parcel, req.body.email]);
  res.redirect(303, `/parcels/${req.params.parcel}`);
}

/** Called by the depot each time a parcel moves. */
async function parcelMoved(req: Request, res: Response) {
  const told = await tellFollowers(req.body);
  res.json({ told });
}

trackRoutes.get("/parcels/:parcel", showParcel);
trackRoutes.post("/parcels/:parcel/followers", followParcel);
trackRoutes.post("/parcel-events", parcelMoved);
