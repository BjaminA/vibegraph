// WHAT A BROKER IS HANDED, READ (2026-11-02, M-BROKER.5). Where the code does
// not show the command name at a broker site, the deterministic reading
// (broker_helpers.ts) lists what the helper that builds it can return and
// under which condition; which condition holds where the code runs, and what
// a site the helper reading does not reach hands, is not in the code. The
// Claude reading that code says it as a CLAIM (claim_store.ts, verb `hands`),
// citing the lines, and a person agrees or rejects it:
//
//   about    a helper on the box (`file:function`) or one unread site (`file:line`)
//   object   the command name the service receives, or `none` (the site hands
//            it no command: a cache key, a list of script names)
//   when     the condition it holds under, as the code or the deployment says
//   ships    that condition holds in the configuration that runs (cited)
//
// Checked before it is stored: the subject is a broker box, `about` is one of
// its helpers or unread sites, every cited line exists (hashed, so an edit
// makes it STALE), and a helper whose every return is a literal can only be
// claimed to hand one of them. Only an AGREED, live reading reaches the map's
// verdicts (`broker-allows`); a proposed one is shown, labelled, and counts
// for nothing.

import type { ArchModelRecord } from "../shared/protocol.ts";
import { claimChanges, loadClaims, saveClaims, windowOf, type StoredClaim } from "./claim_store.ts";
import { hash16 } from "./brief_facts.ts";

export interface HandsInput { subject: string; object: string; helper?: string; site?: string; when?: string; ships?: boolean; cites: string[]; why?: string; by: "agent" | "person" }

const NAME = /^[\w.@+\/:-]{1,120}$/;

export function proposeHandsClaim(root: string, model: ArchModelRecord, readLines: (f: string) => string[] | null, input: HandsInput, now: Date = new Date()): { ok: boolean; claim?: StoredClaim; reasons: string[] } {
  const reasons: string[] = [];
  const box = model.nodes.find((n) => n.id === input.subject.trim() && n.kind === "broker");
  if (!box) reasons.push(`${input.subject} is not a broker box on the map (\`vibegraph-knowledge brokers\` lists them)`);
  const object = input.object.trim();
  if (object !== "none" && !NAME.test(object)) reasons.push(`"${object}" is not a command name (or \`none\`)`);
  const about = (input.helper ?? input.site ?? "").trim();
  if (!!input.helper === !!input.site) reasons.push("a reading is about one helper (--helper file:function) or one site (--site file:line)");
  const helper = box?.commandHelpers?.find((h) => h.helper === about);
  if (box && input.helper && !helper) reasons.push(`${about} is not a helper that builds this broker's command (\`vibegraph-knowledge brokers\` lists them)`);
  if (box && input.site && !(box.commandSites ?? []).some((s) => `${s.file}:${s.line}` === about && s.command === null && !s.helper)) reasons.push(`${about} is not one of this broker's unread sites`);
  // a helper whose every return is a literal can hand only those
  if (helper && object !== "none" && helper.options.every((o) => o.name !== null) && !helper.options.some((o) => o.name === object)) {
    reasons.push(`the code shows ${about} hands only ${[...new Set(helper.options.map((o) => `\`${o.name}\``))].join(", ")}`);
  }
  if (input.when && input.when.length > 200) reasons.push("--when is one condition, at most 200 characters");
  if (!input.cites.length) reasons.push("a reading cites at least one line it rests on (--cite file:line)");
  const hashes: Record<string, string> = {}, basis: Record<string, string> = {};
  for (const c of input.cites) {
    const m = /^(.+):(\d+)$/.exec(c.trim());
    if (!m) { reasons.push(`${c} is not file:line`); continue; }
    const lines = readLines(m[1]);
    const n = Number(m[2]);
    if (!lines) { reasons.push(`${m[1]} is not a file in the project`); continue; }
    if (n < 1 || n > lines.length) { reasons.push(`${c} does not exist (${m[1]} has ${lines.length} lines)`); continue; }
    hashes[c] = hash16(windowOf(lines, n));
    basis[c] = lines[n - 1].trim().slice(0, 160);
  }
  const rec = loadClaims(root);
  const same = rec.claims.find((k) => k.verb === "hands" && k.subject === box?.id && (k.helper ?? k.site) === about && k.object === object && (k.when ?? "") === (input.when ?? "") && k.status !== "rejected");
  if (same) reasons.push(`already claimed as ${same.id} (${same.status})`);
  if (reasons.length || !box) return { ok: false, reasons };
  const id = `k${rec.claims.reduce((mx, k) => Math.max(mx, Number(k.id.slice(1)) || 0), 0) + 1}`;
  const claim: StoredClaim = {
    id, subject: box.id, verb: "hands", object, ...(input.helper ? { helper: about } : { site: about }),
    ...(input.when ? { when: input.when } : {}), ...(input.ships ? { ships: true as const } : {}),
    cites: Object.keys(hashes), hashes, basis, ...(input.why ? { why: input.why.slice(0, 400) } : {}),
    by: input.by, at: now.toISOString(), status: "proposed",
  };
  rec.claims.push(claim);
  saveClaims(root, rec);
  return { ok: true, claim, reasons: [] };
}

/** The readings onto each broker box: proposed and agreed, stale marked. */
export function stampBrokerClaims(model: ArchModelRecord, claims: readonly StoredClaim[], readLines: (f: string) => string[] | null): void {
  for (const n of model.nodes) {
    if (n.kind !== "broker") continue;
    const mine = claims.filter((k) => k.verb === "hands" && k.subject === n.id && k.status !== "rejected");
    if (!mine.length) continue;
    n.commandClaims = mine.map((k) => ({
      id: k.id, about: (k.helper ?? k.site)!, name: k.object, ...(k.when ? { when: k.when } : {}), ...(k.ships ? { ships: true as const } : {}),
      status: k.status as "proposed" | "ratified", ...(claimChanges(k, readLines).length ? { stale: true as const } : {}),
      ...(k.decided?.by ? { by: k.decided.by } : {}),
    }));
  }
}
