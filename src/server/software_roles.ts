// WHAT A SPEC SAYS ITS OPERATIONS' ARGUMENTS DO (2026-10-23, from a field
// review: the library specs stated the right rules, yet the untrusted-input
// pass and the specs were not connected). An operation of a software spec may
// say which argument plays which role (src/shared/sink_roles.ts), that it
// registers a callback a caller sends input to, and which roles calling it
// guards. A RATIFIED spec's operations become rows of the sink and caller
// tables, so each new library spec extends what `dataflow` sees with no
// change to the analysis. A draft is used nowhere.
//
// Matched by the operation's METHOD name in a file that imports one of the
// spec's packages: the receiver's own origin is not traced (said in the limits).

import type { SoftwareOperation, SoftwareSpec } from "../shared/software_types.ts";
import { ROLE_LABEL, type SinkRole, type SinkRow } from "../shared/sink_roles.ts";
import type { CallerRow, CallerTrust } from "../shared/caller_trust.ts";

export const ARG_ROLES = Object.keys(ROLE_LABEL) as SinkRole[];
const TRUSTS: CallerTrust[] = ["untrusted", "operator", "trusted"];
const argOk = (a: unknown) => (Number.isInteger(a) && (a as number) >= 0 && (a as number) < 10) || (typeof a === "string" && /^[A-Za-z_$][\w$]{0,39}$/.test(a));

/** `Client.query(text, values)` → `query`; `registerTool` → `registerTool`. */
export function methodOf(name: string): string {
  return name.split("(")[0].trim().split(/[.\s#:]+/).filter(Boolean).pop() ?? name;
}

/** The reason an operation's role fields are malformed, or null. */
export function opRolesInvalid(o: Partial<SoftwareOperation>): string | null {
  if (o.args !== undefined) {
    if (!Array.isArray(o.args) || o.args.length > 6) return "args must be a list of at most 6 {arg, role}";
    for (const a of o.args) if (!a || !argOk(a.arg) || !ARG_ROLES.includes(a.role)) return `args: each needs arg (an index 0–9 or an option key) and role (${ARG_ROLES.join("|")})`;
  }
  if (o.callback !== undefined) {
    const c = o.callback;
    if (!c || !argOk(c.arg) || typeof c.caller !== "string" || !c.caller.trim() || c.caller.length > 80 || !TRUSTS.includes(c.trust)) return `callback needs arg, caller (≤ 80 chars) and trust (${TRUSTS.join("|")})`;
  }
  if (o.guards !== undefined) {
    if (!Array.isArray(o.guards) || !o.guards.every((g) => g === "auth" || ARG_ROLES.includes(g as SinkRole))) return `guards must be a list of auth|${ARG_ROLES.join("|")}`;
  }
  return null;
}

/** A draft's role fields, kept only when well formed (each dropped alone). */
export function parseOpRoles(o: Record<string, unknown>): Pick<SoftwareOperation, "args" | "callback" | "guards"> {
  const out: Pick<SoftwareOperation, "args" | "callback" | "guards"> = {};
  const args = Array.isArray(o.args) ? (o.args as Array<Record<string, unknown>>).filter((a) => a && argOk(a.arg) && ARG_ROLES.includes(a.role as SinkRole)).slice(0, 6).map((a) => ({ arg: a.arg as number | string, role: a.role as SinkRole })) : [];
  if (args.length) out.args = args;
  const c = o.callback as Record<string, unknown> | undefined;
  if (c && argOk(c.arg) && typeof c.caller === "string" && c.caller.trim() && TRUSTS.includes(c.trust as CallerTrust)) out.callback = { arg: c.arg as number | string, caller: c.caller.trim().slice(0, 80), trust: c.trust as CallerTrust };
  const guards = Array.isArray(o.guards) ? (o.guards as unknown[]).filter((g): g is SinkRole | "auth" => g === "auth" || ARG_ROLES.includes(g as SinkRole)) : [];
  if (guards.length) out.guards = [...new Set(guards)];
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The sink and caller rows a set of specs contributes (ratified ones only). */
export function specRows(specs: readonly SoftwareSpec[]): { sinks: SinkRow[]; callers: CallerRow[] } {
  const sinks: SinkRow[] = [];
  const callers: CallerRow[] = [];
  for (const s of specs) {
    if (s.status !== "ratified" || !s.identity.packages.length) continue;
    for (const o of s.operations) {
      const method = methodOf(o.name);
      if (!/^[A-Za-z_$][\w$]*$/.test(method)) continue;
      const callee = new RegExp(`(^|\\.)${esc(method)}$`);
      const source = `the ${s.tool} spec, operation ${o.name}${o.cite ? ` ("${o.cite.slice(0, 60)}")` : " (inferred)"}`;
      for (const a of o.args ?? []) {
        for (const lang of ["jsts", "python"] as const) {
          sinks.push({ id: `spec:${s.tool}:${o.name}:${a.arg}`, role: a.role, lang, imports: s.identity.packages, callee, arg: typeof a.arg === "number" ? a.arg : "any", source });
        }
      }
      if (o.callback) {
        const c = o.callback;
        callers.push({
          id: `spec:${s.tool}:${o.name}`, on: "callback", imports: s.identity.packages, callee,
          handler: typeof c.arg === "number" ? "argument" : { key: [c.arg] },
          caller: c.caller, trust: c.trust, why: `the ${s.tool} spec says so`, input: "input", params: "all", source,
        });
      }
    }
  }
  return { sinks, callers };
}
