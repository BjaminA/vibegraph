// `broker-allows` (2026-11-02, M-BROKER.3, a field review: a platform service
// that starts the command a client hands it allow-lists by NAME, so "allowing
// bash allows everything, because bash's whole job is to run other
// programs"). The rule names a broker (its box id, its npm scope, or one of
// its client packages) and the command names it may be handed. It reads the
// architecture model's broker box (arch_brokers.ts), so the map and the check
// cannot disagree about which hops pass through it or what they hand it.
//
// A site's name, strongest first (M-BROKER.5):
//   the call shows it                         → that name
//   an AGREED, live reading (a `hands` claim) → its name, when it holds where
//                                               the code runs (or always);
//                                               `none`: the site hands no command
//   the helper that builds it (its returns)   → every name it can return,
//                                               each under its condition
//
//   violated      a name not in the list, shown unconditionally or agreed to
//                 run (file:line, and the claim it rests on)
//   unverifiable  a name only POSSIBLE under a condition the code does not
//                 settle (said, with the condition), or a site still unread
//   pass          every site hands it a listed name
//
// What the service itself permits (its own allow-list, who may run what) is
// not in the code and is not read; this checks what the code hands it.

import { brokerIdFor } from "../shared/arch_protocol.ts";
import { passed, violated, type RuleResult } from "./check_result.ts";

export interface BrokerAllowsCheck { rule: "broker-allows"; broker: string; commands: string[] }
/** the part of the map this reads, by its shape: the grammar's type graph
 *  never takes protocol.ts in (it reaches the stores) */
interface Option { name: string | null; expr: string; when: string | null; env?: readonly string[]; at: string }
interface BrokerBox {
  id: string;
  commandSites?: ReadonlyArray<{ command: string | null; file: string; line: number; helper?: string }>;
  commandHelpers?: ReadonlyArray<{ helper: string; options: readonly Option[] }>;
  commandClaims?: ReadonlyArray<{ id: string; about: string; name: string; when?: string; ships?: true; status: string; stale?: true }>;
}
export interface BrokerFacts { archModel?: { nodes: readonly BrokerBox[] } | null }
type Result = RuleResult; // the contract: check_result.ts

export function isBrokerAllowsCheck(c: Record<string, unknown>): boolean {
  return c.rule === "broker-allows" && typeof c.broker === "string" && !!c.broker.trim()
    && Array.isArray(c.commands) && c.commands.length > 0 && c.commands.every((s) => typeof s === "string" && !!s.trim());
}

const many = (xs: string[]) => `${xs.slice(0, 4).join(", ")}${xs.length > 4 ? ", …" : ""}`;
const tick = (n: string) => `\`${n}\``;

export function checkBrokerAllows(facts: BrokerFacts, c: BrokerAllowsCheck): Result {
  const model = facts.archModel;
  if (!model) return { verdict: "unverifiable", reason: "no architecture model was supplied to this check. NOT treated as satisfied.", offenders: [] };
  const id = brokerIdFor(c.broker);
  const name = id.slice(7);
  const box = model.nodes.find((n) => n.id === id);
  if (!box) return { verdict: "unverifiable", reason: `no command hop reaches a broker ${name} (a platform client that carries a named command). NOT treated as satisfied.`, offenders: [] };
  const allowed = new Set(c.commands);
  const helpers = new Map((box.commandHelpers ?? []).map((h) => [h.helper, h]));
  const agreed = (box.commandClaims ?? []).filter((k) => k.status === "ratified" && !k.stale);
  const bad: Array<{ site: string; name: string; per?: string }> = [];
  // what a site CAN be handed under a condition nothing settles: by its
  // helper (or the site itself, for an agreed conditional reading)
  const possible = new Map<string, { what: Set<string>; sites: Set<string> }>();
  const maybe = (key: string, site: string, what: string) => {
    const p = possible.get(key) ?? possible.set(key, { what: new Set(), sites: new Set() }).get(key)!;
    p.what.add(what); p.sites.add(site);
  };
  const unread: string[] = [];
  const seen = new Set<string>();
  const used = new Set<string>();
  let none = 0;
  for (const s of box.commandSites ?? []) {
    const site = `${s.file}:${s.line}`;
    if (s.command !== null) { seen.add(s.command); if (!allowed.has(s.command)) bad.push({ site, name: s.command }); continue; }
    const mine = agreed.filter((k) => k.about === site || (!!s.helper && k.about === s.helper));
    const holds = mine.filter((k) => k.ships || !k.when);
    if (holds.some((k) => k.name === "none")) { none++; holds.forEach((k) => used.add(k.id)); continue; }
    if (holds.length) {
      for (const k of holds) { used.add(k.id); seen.add(k.name); if (!allowed.has(k.name)) bad.push({ site, name: k.name, per: k.id }); }
      continue;
    }
    // agreed readings that each hold only under a condition: what it can be handed
    const conditional = mine.filter((k) => k.when && !k.ships && k.name !== "none");
    if (conditional.length) {
      for (const k of conditional) { used.add(k.id); seen.add(k.name); if (!allowed.has(k.name)) maybe(site, site, `${tick(k.name)} when ${k.when} (agreed reading ${k.id})`); }
      continue;
    }
    const h = s.helper ? helpers.get(s.helper) : undefined;
    if (!h) { unread.push(site); continue; }
    for (const o of h.options) {
      const env = o.env?.length ? ` [${o.env.join(", ")}]` : "";
      if (o.name === null) { maybe(h.helper, site, `the computed ${tick(o.expr)} when ${o.when ?? "always"}${env}`); continue; }
      seen.add(o.name);
      if (allowed.has(o.name)) continue;
      if (o.when === null) { bad.push({ site, name: o.name }); continue; }
      maybe(h.helper, site, `${tick(o.name)} when ${o.when}${env}`);
    }
  }
  const allow = c.commands.map(tick).join(", ");
  const poss = [...possible].map(([key, p]) => `${p.sites.size} site(s) ${key === [...p.sites][0] && p.sites.size === 1 ? `at ${key}` : `through ${key}`} can hand ${[...p.what].join("; ")}`);
  const rest = [
    ...(poss.length ? [`${poss.join("; ")} (an agreed reading of which condition runs settles it: \`claim propose --verb hands … --ships\`)`] : []),
    ...(unread.length ? [`${unread.length} site(s) hand it a name this reading does not see (computed, or built inside a helper): ${many(unread)}`] : []),
  ];
  const tail = rest.length ? ` ${rest.join(". ")}.` : "";
  const by = used.size ? `; agreed readings used: ${[...used].sort().join(", ")}` : "";
  if (bad.length) {
    const names = [...new Set(bad.map((b) => b.name))];
    return violated(`${bad.length} call site(s) hand ${name} ${names.map(tick).join(", ")}, not in the allowed ${allow}: ${many(bad.map((b) => `${b.site} (${b.name}${b.per ? `, per agreed reading ${b.per}` : ""})`))}${by}.${tail}`,
      [...new Set(bad.map((b) => b.site))], "the command names the code, an agreed reading or a helper shows each call site handing the service");
  }
  if (rest.length) return { verdict: "unverifiable", reason: `every name the code or an agreed reading shows is allowed, but${tail.slice(0, -1)}. NOT treated as satisfied.`, offenders: [] };
  return passed(`${(box.commandSites ?? []).length} call site(s) hand ${name} only ${[...seen].sort().map(tick).join(", ")}${none ? ` (${none} hand it no command, per an agreed reading)` : ""}${by}; a hop the crossings do not make is not seen, and what the service itself permits is not read`,
    ["a hop the crossings do not make", "what the service itself permits"]);
}

export function describeBrokerAllows(c: BrokerAllowsCheck): string {
  return `${c.broker} is handed only ${c.commands.join(", ")}`;
}
