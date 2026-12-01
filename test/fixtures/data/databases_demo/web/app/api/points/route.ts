import { pointsOf } from "../../../lib/server/balance";
import { ledgerDbFor } from "../../../lib/server/db";
import { salesFor, customers, regions, audit } from "../../../lib/server/report";
import { connect } from "@acme/grpc";

export async function GET(req: Request) {
  const db = ledgerDbFor(connect("platform:443"));
  const id = new URL(req.url).searchParams.get("id") ?? "";
  return Response.json({
    points: await pointsOf(db, id),
    sales: await salesFor("north"),
    customers: await customers("north"),
    regions: await regions(),
    audit: await audit((globalThis as any).auditDb),
  });
}
