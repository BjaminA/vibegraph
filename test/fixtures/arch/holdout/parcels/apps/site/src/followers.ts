import { rows } from "@parcels/data";
import { wording, type ParcelEvent } from "@parcels/shipment";
import { email } from "./email";

export async function tellFollowers(event: ParcelEvent): Promise<number> {
  const followers = await rows<{ email: string }>("SELECT email FROM followers WHERE parcel = $1", [event.parcel]);
  for (const follower of followers) {
    await email(follower.email, `Parcel ${event.parcel}`, wording(event));
  }
  return followers.length;
}
