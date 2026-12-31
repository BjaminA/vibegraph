// The answer key: read, refused when malformed, and resolved to unit ids.
//
// A case names its files and entry points by LOGICAL keys ("invoiceRoutes"),
// so a held-out variant gives a second path map (`labelsOf` + `files`) and is
// scored by the very same labels.

import { readFileSync } from "node:fs";

export const AXES = ["logical", "runtime", "deployment", "trust"];
export const LABELS = ["must-link", "must-separate", "ambiguous"];
export const SETS = ["headline", "held-out", "pending"];
export const STATUSES = ["authored", "pending-maintainer-review"];
export const KINDS = ["entry-point", "module"];

const CASE_FIELDS = new Set(["id", "root", "set", "status", "labelsOf", "files", "entryPoints", "noSingleOwner", "pairs"]);
const PAIR_FIELDS = new Set(["id", "axis", "a", "b", "label", "rationale"]);
const SHARED_FIELDS = new Set(["unit", "axis", "rationale"]);

const isObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const said = (x) => typeof x === "string" && x.trim().length > 0;
const cleanPath = (p) => said(p) && !p.startsWith("/") && !p.includes("\\") && !p.split("/").some((s) => s === "" || s === "." || s === "..");

/** Every problem with a raw answer key, as sentences; [] when it is sound. */
export function answerProblems(raw) {
  const out = [];
  if (!isObject(raw)) return ["the answer key is not an object"];
  if (raw.version !== "1") out.push(`unsupported version ${JSON.stringify(raw.version)}: this scorer reads "1"`);
  if (!Array.isArray(raw.cases) || !raw.cases.length) return [...out, "the answer key has no cases"];
  const ids = new Set();
  for (const c of raw.cases) {
    if (!isObject(c) || !said(c.id)) { out.push("a case has no id"); continue; }
    const at = (msg) => out.push(`case ${c.id}: ${msg}`);
    if (ids.has(c.id)) at("the id is used twice");
    ids.add(c.id);
    for (const k of Object.keys(c)) if (!CASE_FIELDS.has(k)) at(`unknown field "${k}"`);
    if (!cleanPath(c.root)) at("root is not a path inside the repository");
    if (!SETS.includes(c.set)) at(`unknown set "${c.set}"`);
    if (!STATUSES.includes(c.status)) at(`unknown status "${c.status}"`);
    // a label nobody reviewed can never reach a headline total
    if ((c.status === "pending-maintainer-review") !== (c.set === "pending")) at(`status "${c.status}" cannot be in set "${c.set}"`);
    if (!isObject(c.files) || !Object.keys(c.files).length) { at("files is missing"); continue; }
    for (const [k, p] of Object.entries(c.files)) if (!cleanPath(p)) at(`file "${k}" is not a path inside the case`);
    if (new Set(Object.values(c.files)).size !== Object.keys(c.files).length) at("two file keys name one path");
    if (c.labelsOf !== undefined) variantProblems(c, raw.cases, at);
    else labelProblems(c, at);
  }
  return out;
}

function variantProblems(c, cases, at) {
  for (const k of ["entryPoints", "noSingleOwner", "pairs"]) if (c[k] !== undefined) at(`"${k}" belongs to the case its labels come from`);
  const base = cases.find((x) => isObject(x) && x.id === c.labelsOf);
  if (!base || base.labelsOf !== undefined || base === c) { at(`labelsOf names no labelled case: "${c.labelsOf}"`); return; }
  if (c.set !== "held-out") at("a case that borrows its labels is a held-out variant");
  const want = Object.keys(base.files ?? {}).sort().join(","), have = Object.keys(c.files).sort().join(",");
  if (want !== have) at(`its path map must name exactly the files of "${base.id}"`);
}

function labelProblems(c, at) {
  const kinds = new Map(Object.keys(c.files).map((k) => [k, "module"]));
  if (!isObject(c.entryPoints)) at("entryPoints is missing");
  for (const [k, e] of Object.entries(isObject(c.entryPoints) ? c.entryPoints : {})) {
    if (kinds.has(k)) at(`"${k}" names both a file and an entry point`);
    if (!isObject(e) || !said(e.symbol) || !Object.hasOwn(c.files, e.file)) at(`entry point "${k}" needs a symbol and a known file`);
    kinds.set(k, "entry-point");
  }
  if (!Array.isArray(c.noSingleOwner)) at("noSingleOwner is missing");
  for (const s of Array.isArray(c.noSingleOwner) ? c.noSingleOwner : []) {
    for (const k of Object.keys(s ?? {})) if (!SHARED_FIELDS.has(k)) at(`noSingleOwner has an unknown field "${k}"`);
    if (!kinds.has(s?.unit)) at(`noSingleOwner names an unknown unit "${s?.unit}"`);
    if (!AXES.includes(s?.axis)) at(`noSingleOwner has an unknown axis "${s?.axis}"`);
    if (!said(s?.rationale)) at(`noSingleOwner "${s?.unit}" has no rationale`);
  }
  if (!Array.isArray(c.pairs) || !c.pairs.length) { at("pairs is missing"); return; }
  const ids = new Set(), seen = new Set();
  for (const p of c.pairs) {
    if (!isObject(p) || !said(p.id)) { at("a pair has no id"); continue; }
    const pat = (msg) => at(`pair ${p.id}: ${msg}`);
    if (ids.has(p.id)) pat("the id is used twice");
    ids.add(p.id);
    for (const k of Object.keys(p)) if (!PAIR_FIELDS.has(k)) pat(`unknown field "${k}"`);
    if (!AXES.includes(p.axis)) pat(`unknown axis "${p.axis}"`);
    if (!LABELS.includes(p.label)) pat(`unknown label "${p.label}"`);
    if (!said(p.rationale)) pat("no rationale");
    for (const u of [p.a, p.b]) if (!kinds.has(u)) pat(`unknown unit "${u}"`);
    if (p.a === p.b) pat("it pairs a unit with itself");
    if (kinds.has(p.a) && kinds.has(p.b) && kinds.get(p.a) !== kinds.get(p.b)) pat("it pairs an entry point with a module: they are scored apart");
    const key = `${p.axis}|${[p.a, p.b].sort().join("|")}`;
    if (seen.has(key)) pat("this pair is already labelled on this axis");
    seen.add(key);
  }
}

/** The key with every logical name resolved to a unit id, or an error naming
 *  every problem. A resolved case is what the scorer reads. */
export function parseAnswers(raw) {
  const problems = answerProblems(raw);
  if (problems.length) throw new Error(`the answer key was refused:\n  ${problems.join("\n  ")}`);
  return raw.cases.map((c) => {
    const labels = c.labelsOf ? raw.cases.find((x) => x.id === c.labelsOf) : c;
    const unit = (k) => {
      const e = labels.entryPoints[k];
      return e ? { key: k, kind: "entry-point", id: `${c.files[e.file]}:${e.symbol}` } : { key: k, kind: "module", id: c.files[k] };
    };
    return {
      id: c.id, root: c.root, set: c.set, status: c.status, ...(c.labelsOf ? { labelsOf: c.labelsOf } : {}),
      units: [...Object.keys(labels.entryPoints), ...Object.keys(labels.files)].map(unit),
      noSingleOwner: labels.noSingleOwner.map((s) => ({ axis: s.axis, rationale: s.rationale, ...unit(s.unit) })),
      pairs: labels.pairs.map((p) => ({
        id: p.id, axis: p.axis, label: p.label, rationale: p.rationale,
        kind: unit(p.a).kind, a: unit(p.a).id, b: unit(p.b).id,
      })),
    };
  });
}

export const loadAnswers = (path) => parseAnswers(JSON.parse(readFileSync(path, "utf-8")));

/** A labelled unit that the analysed project does not hold is an error in the
 *  key (a renamed file, a typo), never a silent miss. */
export function checkUnits(kase, eligible) {
  const have = { "entry-point": new Set(eligible.entryPoints), module: new Set(eligible.modules.map((m) => m.id)) };
  const gone = kase.units.filter((u) => !have[u.kind].has(u.id));
  if (gone.length) {
    throw new Error(`case ${kase.id}: the answer key names ${gone.length} unit(s) the project does not hold: ${gone.map((u) => `${u.key} (${u.kind} ${u.id})`).join(", ")}`);
  }
}
