#!/usr/bin/env node
// cross_check.mjs: the staging area for joins between VibeGraph's lenses.
//
// A join asks one question that needs facts from two places (where code runs
// and what it writes; what a person stated and what the host runs). A join is
// prototyped here, as a LEAD for a person to judge, and promoted into the lens
// its root class names once it has fired on two projects; then it is deleted
// from this file and marked retired in ../joins.md. The seven joins this skill
// started with (J1 to J7) are all retired: each lens now answers its question.
//
// usage: node cross_check.mjs [--root <dir>] [--vg "<vibegraph command>"] [--json] [--only J8,J9]
// exit 0 no leads · 1 leads to judge · 2 a lens could not be read (the result is incomplete)
//
// Read-only on the project: it runs VibeGraph's zero-token reports and reads
// .vibegraph/; it never writes there.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const ROOT = resolve(opt("--root", process.cwd()));
const VG = opt("--vg", process.env.VIBEGRAPH_BIN || "vibegraph");
const AS_JSON = args.includes("--json");
const ONLY = opt("--only", "") ? new Set(opt("--only", "").split(",")) : null;

const ROOTS = {
  R1: "lenses do not share facts",
  R2: "rules are scoped by path or name, not by a derived fact",
  R3: "recognition is by name list or by language, not by behaviour",
  R4: "stated state is not re-checked against what is observed",
  R5: "silence is reported as absence",
};

// where each retired join lives now (../joins.md has the detail)
const RETIRED = [
  ["J1", "a store written from the browser, and the database each side reaches", "data-zones, findings (browser-write)"],
  ["J2", "a stated path through a stopped process, or an entry that is gone", "host, findings (stated-path-stale), architecture --drift"],
  ["J3", "a gate recognised by what the handler does", "exposure"],
  ["J4", "stores with no seen writer; test fixtures as writers", "data-zones (seen / declared / unseen, fixtures)"],
  ["J5", "shell and Python writes into a cache root", "data-zones"],
  ["J6", "drift while a proposal hides the groups; groups held by id", "architecture --drift"],
  ["J7", "agreed rules about where code runs", "constraints harvest, check"],
];

// ---- inputs a join may read --------------------------------------------------------------

const lensStatus = {};
/** One zero-token report as JSON, or null (recorded as unreadable: the result is incomplete). */
function lens(sub) {
  const quoted = `'${ROOT.replace(/'/g, `'\\''`)}'`;
  const r = spawnSync("sh", ["-c", `${VG} ${sub} ${quoted} --json`], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  try { const v = JSON.parse(r.stdout); lensStatus[sub] = "read"; return v; } catch {
    lensStatus[sub] = `UNAVAILABLE (exit ${r.status}${r.stderr ? `: ${r.stderr.trim().split("\n")[0].slice(0, 160)}` : ""})`;
    return null;
  }
}
/** A file a person's decisions live in, under .vibegraph/, or null. */
function stored(rel) {
  const p = join(ROOT, ".vibegraph", rel);
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; }
}

// ---- the joins staged here (none today) ------------------------------------------------------
// Each: { id, root: "R1".."R5", run(ctx) } where run calls ctx.lead(severity, title, evidence, next).

const JOINS = [];

const leads = [];
for (const j of JOINS) {
  if (ONLY && !ONLY.has(j.id)) continue;
  j.run({ lens, stored, root: ROOT, lead: (severity, title, evidence, next) => leads.push({ join: j.id, severity, title, evidence, root: j.root, rootMeans: ROOTS[j.root], next }) });
}

// ---- report ---------------------------------------------------------------------------------

const incomplete = Object.values(lensStatus).some((s) => s !== "read");
const order = { high: 0, review: 1, info: 2 };
leads.sort((a, b) => order[a.severity] - order[b.severity] || a.join.localeCompare(b.join));
if (AS_JSON) {
  console.log(JSON.stringify({ root: ROOT, lenses: lensStatus, leads, retired: RETIRED.map(([id, question, lensName]) => ({ id, question, lens: lensName })) }, null, 2));
} else {
  console.log(`# Cross-lens leads (${leads.length} from ${JOINS.length} staged join${JOINS.length === 1 ? "" : "s"})\n`);
  if (Object.keys(lensStatus).length) console.log(`Lenses: ${Object.entries(lensStatus).map(([k, v]) => `${k} ${v}`).join(" · ")}\n`);
  for (const l of leads) {
    console.log(`- [${l.severity.toUpperCase()}] ${l.join} ${l.title}`);
    for (const e of l.evidence) console.log(`  ${e}`);
    console.log(`  root ${l.root}: ${l.rootMeans}`);
    console.log(`  next: ${l.next}`);
  }
  if (!JOINS.length) console.log("No join is staged here today. The ones this skill started with are answered by the lenses:");
  else if (!leads.length) console.log("No leads. Not a clean bill: a join finds only what its patterns spell. Retired joins:");
  for (const [id, question, lensName] of RETIRED) console.log(`- ${id}, ${question}: ${lensName}`);
}
process.exit(incomplete ? 2 : leads.length ? 1 : 0);
