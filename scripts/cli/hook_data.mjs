// An edit to a file the IR does not parse: data, configuration, a log,
// generated output (2026-10-30, a field review: the post-edit hook returned at
// once for anything that was not source, so a hand edit to `dist/`, a rewrite
// of an append-only log or an edit under a secret folder passed unseen).
// Checked only when something reads such an edit: a stated rule that reads the
// delta (append-only, generated-by), a `command` check watching the file, or a
// ratified store (src/server/store_table.ts) that holds it.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ratifiedStores, storeFor } from "../../src/server/store_table.ts";
import { pathAllowed } from "../../src/shared/path_match.ts";

const clausesOf = (c) => [...(c.checks ?? []), ...(c.check ? [c.check] : [])];
const watches = (k, rel) => k?.rule === "command" && (!k.when?.length || pathAllowed(rel, k.when));
/** a rule that reads the delta, about this file */
const deltaRuleOn = (k, rel) => (k?.rule === "append-only" && pathAllowed(rel, k.files ?? []))
  || (k?.rule === "generated-by" && pathAllowed(rel, [k.outputs, ...(k.inputs ?? []), ...(k.by ?? [])].filter(Boolean)))
  // 2026-10-30: a data check (data_checks.ts) on the collection the edited record is in, by its glob
  || (DATA_RULES.has(k?.rule) && pathAllowed(rel, [k.collection, k.to].filter((g) => typeof g === "string" && /[/*.]/.test(g))));
const DATA_RULES = new Set(["schema-conforms", "refs-resolve", "unique", "field-writers"]);

/** Does anything read an edit to this non-source file? */
export function nonSourceInterest(absRoot, rel, constraints) {
  if (constraints.some((c) => clausesOf(c).some((k) => deltaRuleOn(k, rel) || watches(k, rel)))) return true;
  return !!storeFor(ratifiedStores(absRoot), rel);
}

/** What the ratified store and the command checks say about this edit. */
export function nonSourceNotes(absRoot, rel, constraints) {
  const notes = [];
  const s = storeFor(ratifiedStores(absRoot), rel);
  const where = s ? `${s.glob} in .vibegraph/stores.json` : "";
  if (s?.kind === "generated") notes.push(`${rel} is generated output (${where}${s.writers.length ? `, written by ${s.writers.slice(0, 2).join(", ")}` : ""}): a hand edit is lost at the next build. Change its generator or its inputs instead.`);
  if (s?.kind === "secret") notes.push(`${rel} is in a secret store (${where}): keep its values out of commits and out of anything sent to a model.`);
  if (s?.kind === "archive") notes.push(`${rel} is an archive copy (${where}): archives are written by the archiving step, not edited.`);
  if (s?.kind === "append-only" && !grewOnly(absRoot, rel)) notes.push(`${rel} only grows (${where}), but this edit changed it above its end.`);
  const watching = constraints.filter((c) => clausesOf(c).some((k) => watches(k, rel))).map((c) => c.id);
  if (watching.length) notes.push(`${rel} is watched by ${watching.join(", ")} (a project command): it runs at the end of the turn.`);
  return notes;
}

/** The file keeps its committed text as a prefix (true when it is new or git cannot say). */
function grewOnly(absRoot, rel) {
  let before;
  try { before = execFileSync("git", ["show", `HEAD:./${rel}`], { cwd: absRoot, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return true; }
  if (!existsSync(join(absRoot, rel))) return false;
  return readFileSync(join(absRoot, rel), "utf-8").startsWith(before);
}
