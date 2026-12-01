// A STORE WRITTEN FROM THE BROWSER (2026-10-29, from a field review: code that
// runs in a user's tab wrote four ledger tables, and no lens asked, because
// where code runs (runs_in.ts) and what it writes (data_zones.ts) were facts of
// two lenses that never met). One join over both: every table or file family a
// browser-placed file writes, with how it came to run there, the database the
// write goes to (store_identity.ts), and whether server code reads a store of
// that name, and if so whether it is the same store, a different one, or one
// the code does not say. Said, not decided: whether the store holds authority
// (a balance, an entitlement, a price) is a person's call; a store that is the
// user's own data is fine in their browser.

import type { RunsInReport } from "./runs_in.ts";
import { placementWhy } from "./runs_in.ts";
import type { SqlOp, SqlZone } from "./sql_zones.ts";
import type { FileZone } from "./file_zones.ts";
import { sameStore } from "./store_identity.ts";
import type { ZoneFinding } from "./zone_checks.ts";

// words that usually name a store holding authority: ordering only
const AUTHORITY = /ledger|credit|balance|payment|entitle|price|charge|refund|rebate|invoice|grant|permission|role|token|session|wallet|quota/i;

const sites = (ops: ReadonlyArray<{ file: string; line: number }>) => {
  const s = [...new Set(ops.map((o) => `${o.file}:${o.line}`))];
  return `${s.slice(0, 3).join(", ")}${s.length > 3 ? ` (+${s.length - 3})` : ""}`;
};

export function browserWrites(tables: readonly SqlZone[], families: readonly FileZone[], runsIn: RunsInReport): ZoneFinding[] {
  const where = (f: string) => runsIn.byFile[f]?.where;
  const inBrowser = (f: string) => where(f) === "browser" || where(f) === "both";
  const onServer = (f: string) => where(f) === "server";
  const out: ZoneFinding[] = [];
  const stores = [
    ...tables.map((z) => ({ name: z.table, kind: "table" as const, writers: z.writers as Array<SqlOp | FileZone["writers"][number]>, readers: z.readers as Array<SqlOp | FileZone["readers"][number]> })),
    ...families.map((z) => ({ name: z.family, kind: "family" as const, writers: z.writers as Array<SqlOp | FileZone["writers"][number]>, readers: z.readers as Array<SqlOp | FileZone["readers"][number]> })),
  ];
  for (const s of stores) {
    const ws = s.writers.filter((w) => inBrowser(w.file));
    if (!ws.length) continue;
    const first = ws[0];
    const why = placementWhy(runsIn, first.file, "browser") ?? `placed ${where(first.file)}`;
    const reads = s.readers.filter((r) => onServer(r.file));
    const wStore = (first as SqlOp).store ?? null;
    const evidence = [
      `written from the browser at ${sites(ws)}${(first as SqlOp).via ? ` through ${(first as SqlOp).via}` : ""}`,
      `${first.file} runs in the browser: ${why}`,
      ...(wStore ? [wStore.database ? `the write goes to ${wStore.database} (${wStore.boundBy ?? "agreed binding"})` : `the write goes to ${wStore.names.slice(0, 3).join(" or ") || "an unnamed database"}${wStore.env.length ? ` (${wStore.env.join(", ")})` : ""}, chosen at ${wStore.at}`] : [s.kind === "table" ? "the database the write goes to: the code does not say" : "a file under the user's own folder or the app's"]),
    ];
    // a sorting aid, said as one: the name reads like authority (a word match, never a verdict)
    const authority = AUTHORITY.test(s.name);
    let severity: ZoneFinding["severity"] = authority ? "review" : "info";
    let title = `code that runs in the browser writes \`${s.name}\``;
    if (reads.length) {
      // each server reader on its own: one that reaches the same store is what matters
      const judged = reads.map((r) => ({ r, same: s.kind === "table" ? sameStore(wStore, (r as SqlOp).store ?? null) : { same: null as null, why: "a file family: which host's folder each side reads is not said" } }));
      const pick = judged.find((j) => j.same.same === true) ?? judged.find((j) => j.same.same === null) ?? judged[0];
      const alike = judged.filter((j) => j.same.same === pick.same.same).map((j) => j.r);
      evidence.push(`server code reads a store of that name at ${sites(alike)}: ${pick.same.why}`);
      const others = judged.filter((j) => j.same.same !== pick.same.same);
      if (others.length) evidence.push(`and at ${sites(others.map((j) => j.r))}: ${others[0].same.why}`);
      if (pick.same.same === true) { severity = "high"; title += ", and server code reads that same store: the server acts on what the client wrote"; }
      else if (pick.same.same === false) title += "; the server reads a different store of the same name";
      else { severity = "review"; title += ", and server code reads a store of that name (same name, store identity unknown)"; }
    }
    if (authority) evidence.push("its name reads like a store that holds authority (a word match, not a verdict)");
    evidence.push("is it the user's own data (fine in their browser) or does it hold authority (a balance, an entitlement, an identity, a price)? Authority belongs behind a server check: a writers-only rule with runsIn \"server\" states it");
    out.push({ kind: "browser-write", severity, zone: s.name, file: first.file, line: first.line, title, evidence });
  }
  return out;
}
