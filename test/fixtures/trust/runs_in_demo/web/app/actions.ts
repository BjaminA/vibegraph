"use server";
import { refund } from "../lib/db";

/** A server action: the browser calls it, the body runs on the server. */
export async function refundOrder(id: string) {
  await refund(id);
}
