// A WAIVER BOUND TO A TEST (2026-10-23, from a field review: a library spec's
// rule said "do not depend on an undocumented option", and a fix depended on
// it for a defensible reason, with a test that pins the library's behaviour.
// The choice was to drop a good rule or live with a permanent violation).
//
// A stated rule may be waived at ONE offending site, with the person's reason,
// bound to a test that pins the behaviour the waiver relies on. The pin is the
// test file's content hash and, when named, the dependency versions the
// behaviour is a property of. While the pin holds, that site reads as waived,
// with its reason; when the test changes, disappears, or a pinned dependency
// moves, the waiver needs re-confirming and the site reads as violated again,
// saying why. A waiver never covers a site it does not name.

import * as fs from "fs";
import * as path from "path";
import { createHash } from "crypto";

export interface RuleWaiver {
  /** the offender as `check` names it (`file:nodeId`) */
  at: string;
  reason: string;
  /** the test that pins the behaviour, project-relative */
  test: string;
  pin: { test: string; deps?: Record<string, string> };
  by: string;
  on: string;
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** A dependency's version as the project pins it: the lockfile's, else the manifest's. */
export function depVersion(root: string, name: string): string | null {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf-8"));
    const v = lock?.packages?.[`node_modules/${name}`]?.version ?? lock?.dependencies?.[name]?.version;
    if (v) return String(v);
  } catch { /* no lockfile */ }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
    const v = pkg?.dependencies?.[name] ?? pkg?.devDependencies?.[name];
    if (v) return String(v);
  } catch { /* no manifest */ }
  try {
    const req = fs.readFileSync(path.join(root, "requirements.txt"), "utf-8");
    const m = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(==|>=|~=)\\s*([^\\s;#]+)`, "im").exec(req);
    if (m) return `${m[1]}${m[2]}`;
  } catch { /* none */ }
  return null;
}

/** The pin for a waiver made now, or why it cannot be made. */
export function pinFor(root: string, test: string, deps: readonly string[] = []): { pin: RuleWaiver["pin"] } | { error: string } {
  let text: string;
  try { text = fs.readFileSync(path.join(root, test), "utf-8"); } catch { return { error: `the test ${test} does not exist: a waiver is bound to a test that pins the behaviour it relies on` }; }
  const pinned: Record<string, string> = {};
  for (const d of deps) {
    const v = depVersion(root, d);
    if (!v) return { error: `the dependency ${d} has no version in package-lock.json, package.json or requirements.txt` };
    pinned[d] = v;
  }
  return { pin: { test: sha(text), ...(deps.length ? { deps: pinned } : {}) } };
}

/** Does the waiver's pin still hold? */
export function waiverHolds(root: string, w: RuleWaiver): { holds: true } | { holds: false; why: string } {
  let text: string;
  try { text = fs.readFileSync(path.join(root, w.test), "utf-8"); } catch { return { holds: false, why: `its test ${w.test} is gone` }; }
  if (sha(text) !== w.pin.test) return { holds: false, why: `its test ${w.test} changed since the waiver` };
  for (const [d, v] of Object.entries(w.pin.deps ?? {})) {
    const now = depVersion(root, d);
    if (now !== v) return { holds: false, why: `${d} moved from ${v} to ${now ?? "nothing"}` };
  }
  return { holds: true };
}

type Verdict = "pass" | "violated" | "unverifiable";
interface Part { verdict: Verdict; reason: string; offenders: string[] }
interface RowLike extends Part { id: string; threads?: Part[] }
export interface Waived { at: string; reason: string; test: string }

function waive<P extends Part>(p: P, ws: readonly RuleWaiver[], root: string): P & { waived?: Waived[] } {
  if (p.verdict !== "violated" || !ws.length) return p;
  const waived: Waived[] = [];
  const reopened: string[] = [];
  const offenders = p.offenders.filter((o) => {
    const w = ws.find((x) => x.at === o);
    if (!w) return true;
    const h = waiverHolds(root, w);
    if (h.holds) { waived.push({ at: o, reason: w.reason, test: w.test }); return false; }
    reopened.push(`the waiver at ${o} needs re-confirming: ${h.why}`);
    return true;
  });
  if (!waived.length && !reopened.length) return p;
  const note = [...waived.map((w) => `waived at ${w.at}: ${w.reason} (pinned by ${w.test})`), ...reopened].join("; ");
  const verdict: Verdict = offenders.length ? "violated" : "pass";
  return { ...p, offenders, verdict, reason: `${p.reason}; ${note}`, ...(waived.length ? { waived } : {}) };
}

/** A rule's result with its waivers applied: waived sites leave the offender
 *  list while their pin holds; the rule passes only when none is left. */
export function applyWaivers<R extends RowLike>(rows: readonly R[], waivers: ReadonlyMap<string, readonly RuleWaiver[]>, root: string): Array<R & { waived?: Waived[] }> {
  return rows.map((r) => {
    const ws = waivers.get(r.id) ?? [];
    if (!ws.length) return r;
    const out = waive(r, ws, root);
    return r.threads?.length ? { ...out, threads: r.threads.map((t) => waive(t, ws, root)) } : out;
  });
}

/** The stored waivers, validated: a malformed one is dropped (and never covers anything). */
export function readWaivers(x: unknown): RuleWaiver[] {
  return (Array.isArray(x) ? x : []).filter((w): w is RuleWaiver => !!w && typeof w === "object"
    && typeof (w as RuleWaiver).at === "string" && typeof (w as RuleWaiver).reason === "string" && (w as RuleWaiver).reason.trim().length > 0
    && typeof (w as RuleWaiver).test === "string" && typeof (w as RuleWaiver).pin?.test === "string");
}
