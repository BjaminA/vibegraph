import { Router, type Request, type Response } from "express";
import { query } from "../support/db";
import { logEvent } from "../support/log";
import { nextDayWithSpace } from "./calendar";
import { freeSlots } from "./slots";

export const bookRoutes = Router();

/** The times a vet is free on a day, or the next day that has one. */
async function showSpaces(req: Request, res: Response): Promise<void> {
  const { vet, day } = req.params;
  const times = await freeSlots(vet, day);
  const next = times.length ? null : await nextDayWithSpace(vet, day);
  res.json({ vet, day, times, next });
}

/** Takes one free time for an animal. */
async function bookAppointment(req: Request, res: Response): Promise<void> {
  const { animal, vet, day, time } = req.body;
  const times = await freeSlots(vet, day);
  if (!times.includes(time)) {
    res.status(409).json({ error: "that time is taken", times });
    return;
  }
  const rows = await query(
    "INSERT INTO visits (animal_id, vet, day, starts_at) VALUES ($1, $2, $3, $4) RETURNING id",
    [animal, vet, day, time],
  );
  logEvent("visit_booked", { id: rows[0].id, vet, day });
  res.status(201).json({ id: rows[0].id });
}

bookRoutes.get("/vets/:vet/spaces/:day", showSpaces);
bookRoutes.post("/visits", bookAppointment);
