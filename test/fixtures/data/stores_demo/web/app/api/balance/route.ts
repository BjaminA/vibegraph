import { balanceOf, notesOf } from "../../../lib/server/balance";
import { serverDbFor } from "../../../lib/server/db";
import { lastNote } from "../../../lib/server/audit";
import { imported } from "../../../lib/server/report";
import { report } from "../../../lib/server/cache";
import { connect } from "@acme/grpc";

export async function GET(req: Request) {
  const db = serverDbFor(connect("platform:443"));
  const id = new URL(req.url).searchParams.get("id") ?? "";
  return Response.json({
    balance: await balanceOf(db, id),
    notes: await notesOf(db),
    last: await lastNote(),
    imports: await imported(db),
    report: report(id),
  });
}
