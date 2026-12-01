import { balance } from "../../../lib/server/ledger";

export async function GET(req: Request) {
  return Response.json(await balance(new URL(req.url).searchParams.get("id") ?? ""));
}
