import { writeFileSync } from "node:fs";

/** Sets the maintenance flag. Nothing checks who is asking. */
export async function POST(req: Request) {
  const body = await req.text();
  writeFileSync("/srv/state/maintenance.txt", body);
  return new Response("ok");
}
