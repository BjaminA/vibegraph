import { addEvent, isTrackingNumber } from "@parcels/shipment";
import { Router, type Request, type Response } from "express";
import { announce } from "./announce";

export const scanRoutes = Router();

const DEPOT = process.env.DEPOT_NAME ?? "Northfield";

/** A parcel comes off a lorry and is read at the gate. */
async function scanIn(req: Request, res: Response) {
  const { parcel } = req.body;
  if (!isTrackingNumber(parcel)) return res.status(422).json({ error: "unreadable label" });
  await announce(await addEvent(parcel, "arrived", DEPOT));
  res.status(201).end();
}

/** The driver reads the label again on the doorstep. */
async function scanDelivered(req: Request, res: Response) {
  const { parcel, leftWith } = req.body;
  if (!isTrackingNumber(parcel)) return res.status(422).json({ error: "unreadable label" });
  await announce(await addEvent(parcel, "delivered", leftWith));
  res.status(201).end();
}

scanRoutes.post("/scans/in", scanIn);
scanRoutes.post("/scans/delivered", scanDelivered);
