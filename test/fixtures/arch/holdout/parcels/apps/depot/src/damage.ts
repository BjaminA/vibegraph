import { rows } from "@parcels/data";
import { addEvent } from "@parcels/shipment";
import { Router, type Request, type Response } from "express";

export const damageRoutes = Router();

/** Depot staff describe a damaged parcel, whether or not anyone has complained. */
async function reportDamage(req: Request, res: Response) {
  const { parcel, place, description } = req.body;
  await addEvent(parcel, "damaged", place);
  await rows("INSERT INTO damage_reports (parcel, place, description) VALUES ($1, $2, $3)", [parcel, place, description]);
  res.status(201).end();
}

/** Staff accept or turn down what a customer has claimed. */
async function settleClaim(req: Request, res: Response) {
  const reports = await rows("SELECT d.id FROM damage_reports d JOIN claims c USING (parcel) WHERE c.id = $1", [req.params.claim]);
  const state = reports.length ? "accepted" : "refused";
  await rows("UPDATE claims SET state = $1, settled_at = now() WHERE id = $2", [state, req.params.claim]);
  res.json({ state });
}

damageRoutes.post("/damage", reportDamage);
damageRoutes.post("/claims/:claim/settlement", settleClaim);
