import { first, rows } from "@parcels/data";
import { Router, type Request, type Response } from "express";
import { email } from "./email";
import { escape, page } from "./page";

export const claimRoutes = Router();

const LIMIT_PENCE = 10000;

/** A customer asks for money back for a broken or missing parcel. */
async function openClaim(req: Request, res: Response) {
  const { parcel, from, pence, story } = req.body;
  const asked = Math.min(Number(pence), LIMIT_PENCE);
  const [claim] = await rows(
    "INSERT INTO claims (parcel, email, pence, story, state) VALUES ($1, $2, $3, $4, 'open') RETURNING id",
    [parcel, from, asked, story],
  );
  await email(from, `Claim ${claim.id}`, "We have your claim and will reply within five days.");
  res.redirect(303, `/claims/${claim.id}`);
}

async function showClaim(req: Request, res: Response) {
  const claim = await first("SELECT id, parcel, pence, state FROM claims WHERE id = $1", [req.params.claim]);
  if (!claim) return res.status(404).end();
  res.send(page(`Claim ${claim.id}`, `<p>Parcel ${escape(claim.parcel)}: ${escape(claim.state)}</p>`));
}

claimRoutes.post("/claims", openClaim);
claimRoutes.get("/claims/:claim", showClaim);
