// A STATED connection fact (2026-12-09, a field review of the edge
// grammar: "the browser → Worker line is '?', but our architecture document
// says the page is served over HTTPS, and nothing lets us say so"). What one
// edge carries that the code cannot show: the page's origin is TLS, a
// platform's client authenticates, the far side checks a credential. A
// registry kind (stated_registry.ts), like E7's facts: quoted from a project
// document, a person's lands agreed, a model's waits. Applied to the map
// after the stated groups (arch_store.ts):
//
//   the code says nothing (protection unknown, no such check)
//       → the STATED value fills it, with its quote
//   the code says the same          → the DERIVED value stays, the fact is named beside it
//   the code says otherwise         → both are said (`conflicts`); the DERIVED value stays
//
// A fact whose quote has left its document is STALE and is not applied.

import * as path from "path";
import { defineRegistryKind, loadRegistry, type RegistryEntry } from "./stated_registry.ts";
import { normalizeForCite } from "./sources.ts";
import { factState, type FactState } from "./stated_facts.ts";
import type { ArchModelRecord } from "../shared/protocol.ts";
import type { CheckValue, EdgeChannels, Protection, Check } from "../shared/edge_grammar.ts";

const PROTECTIONS: Protection[] = ["none", "tls", "mtls"];
const CHECKS: Check[] = ["auth", "credential", "policy", "schema", "allowlist", "handshake"];
export interface ConnectionWhat {
  /** the box the line leaves (a map id: cluster:…, tool:…) */
  from: string;
  /** the box it reaches; a tool's destination box (`tool:fetch@host`) is one */
  to: string;
  channel: "protection" | "checks";
  value: Protection | Check;
  /** the fact, one line */
  text: string;
  quote: string;
  doc: string;
}

const BOX = /^(cluster|tool|hub|actor|zone|broker):\S{1,200}$/;
const projectPath = (p: unknown) => typeof p === "string" && !!p && !p.startsWith("/") && !/^[A-Za-z]:/.test(p) && !p.split(/[\\/]/).includes("..");

export const CONNECTIONS = defineRegistryKind<ConnectionWhat>({
  kind: "connection",
  file: path.join(".vibegraph", "connections.json"),
  validateWhat(w) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return "what is an object: { from, to, channel, value, text, quote, doc }";
    const x = w as Record<string, unknown>;
    if (typeof x.from !== "string" || !BOX.test(x.from)) return "from is a box id on the map (cluster:…, tool:…)";
    if (typeof x.to !== "string" || !BOX.test(x.to)) return "to is a box id on the map (cluster:…, tool:…)";
    if (x.channel === "protection") { if (!PROTECTIONS.includes(x.value as Protection)) return `a protection is one of ${PROTECTIONS.join(", ")}`; }
    else if (x.channel === "checks") { if (!CHECKS.includes(x.value as Check)) return `a check is one of ${CHECKS.join(", ")}`; }
    else return "channel is protection or checks";
    if (typeof x.text !== "string" || !/^[^\n\0]{1,240}$/.test(x.text)) return "text is the fact, one line of at most 240 characters";
    if (typeof x.quote !== "string" || x.quote.trim().length < 12 || x.quote.length > 600) return "quote is the document's own words, 12 to 600 characters";
    if (!projectPath(x.doc)) return "doc is a file in the project";
    return null;
  },
  same: (a, b) => a.from === b.from && a.to === b.to && a.channel === b.channel && a.value === b.value && normalizeForCite(a.quote) === normalizeForCite(b.quote),
  describe: (w) => `${w.from} → ${w.to}: ${w.channel} ${w.value} — ${w.text} (quoted from ${w.doc})`,
});

export interface ConnectionLine { entry: RegistryEntry<ConnectionWhat>; state: FactState }

/** Every connection fact with its state. */
export function connectionFacts(root: string): ConnectionLine[] {
  return loadRegistry<ConnectionWhat>(root, "connection").entries.map((entry) => ({ entry, state: factState(root, entry.what as never) }));
}

export function connectionLine(f: ConnectionLine): string {
  const w = f.entry.what;
  const kind = f.entry.status === "ratified" ? "STATED" : `PROPOSED by ${f.entry.by === "human" ? "a person" : "a model"}, not agreed`;
  const mark = f.state.state === "fresh" ? "" : ` **${f.state.state.toUpperCase()}**: ${f.state.why}`;
  return `${w.from} → ${w.to}: ${w.channel} ${w.value}. ${w.text} (${kind}; ${f.entry.id}) — "${w.quote}" (${f.state.line ? `${w.doc}:${f.state.line}` : w.doc})${mark}`;
}

const DECIDED = new Set(["tls", "mtls", "none"]);

/** One edge's channels with the agreed, fresh facts about it applied. */
export function applyConnection(c: EdgeChannels, facts: ConnectionLine[]): EdgeChannels {
  let out = c;
  for (const f of facts) {
    const w = f.entry.what;
    const ev = `${w.text} "${w.quote}" (${f.state.line ? `${w.doc}:${f.state.line}` : w.doc}; ${f.entry.id}, agreed by a person)`;
    if (w.channel === "protection") {
      const d = out.protection;
      if (!d || !DECIDED.has(d.value)) out = { ...out, protection: { value: w.value as Protection, kind: "STATED", evidence: d ? `${ev}; the code: ${d.evidence}` : ev } };
      else if (d.value !== w.value) out = { ...out, conflicts: [...(out.conflicts ?? []), { channel: "protection", stated: w.value, derived: d.value, evidence: `${ev}; the code: ${d.evidence}` }] };
      else out = { ...out, protection: { ...d, evidence: `${d.evidence}; also stated: ${ev}`.slice(0, 600) } };
    } else {
      const d = out.checks.find((k) => k.value === w.value);
      const stated: CheckValue = { value: w.value as Check, kind: "STATED", evidence: d ? `${ev}; the code: ${d.evidence}` : ev };
      if (!d || d.of) out = { ...out, checks: [...out.checks.filter((k) => k.value !== w.value), stated] };
      else out = { ...out, checks: out.checks.map((k) => (k === d ? { ...d, evidence: `${d.evidence}; also stated: ${ev}`.slice(0, 600) } : k)) };
    }
  }
  return out;
}

/** The map with every agreed, fresh connection fact applied to its edge (before the trust alarm reads it). */
export function withConnectionFacts(model: ArchModelRecord, root: string | null | undefined): ArchModelRecord {
  if (!root) return model;
  let facts: ConnectionLine[];
  try { facts = connectionFacts(root).filter((f) => f.entry.status === "ratified" && f.state.state === "fresh"); } catch { return model; }
  if (!facts.length) return model;
  let changed = false;
  const edges = model.edges.map((e) => {
    const these = facts.filter((f) => f.entry.what.from === e.from && f.entry.what.to === e.to);
    if (!these.length || !e.channels) return e;
    changed = true;
    return { ...e, channels: applyConnection(e.channels, these) };
  });
  return changed ? { ...model, edges } : model;
}
