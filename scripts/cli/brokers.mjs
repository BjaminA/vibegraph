// `vibegraph-knowledge brokers` (2026-11-02, M-BROKER.5): each command broker
// on the map (a platform service a client hands named commands to), what the
// code shows it is handed, and what it does not: the helpers that build the
// command (read from their returns, each name under its condition) and the
// sites no reading reaches yet, with the readings proposed or agreed (`hands`
// claims). Zero tokens. The /vibegraph-brokers skill starts here.
import { resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { cliPath } from "./winpath.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { carrierLine } from "../../src/server/arch_brokers.ts";

export const BROKERS_USAGE = `brokers [--unread] [--json] [<root>]   each command broker: its clients, the names the code hands it, the
                                  helpers that build a name the call does not show (each name under its condition), the sites
                                  still unread, and the readings proposed or agreed (zero tokens; --unread: only what is left)`;

/** The brokers as text, for a person or a skill. */
export function formatBrokers(brokers, onlyUnread = false) {
  if (!brokers.length) return "no command broker on the map: no command hop is carried by a platform client\n";
  const L = [];
  for (const b of brokers) {
    const sites = b.commandSites ?? [];
    const claims = b.commandClaims ?? [];
    const claimLine = (about) => claims.filter((k) => k.about === about).map((k) => `    reading ${k.id} [${k.status}${k.stale ? ", STALE" : ""}]: ${k.name === "none" ? "no command" : `\`${k.name}\``}${k.when ? ` when ${k.when}` : ""}${k.ships ? ", where the code runs" : ""}`);
    L.push(`## ${b.label} (${b.id})`, b.sublabel);
    if (!onlyUnread) {
      for (const c of b.carriers ?? []) L.push(`- carried by ${carrierLine(c)}`);
      L.push(`- names the code shows: ${(b.commands ?? []).join(", ") || "none"}`);
    }
    for (const h of b.commandHelpers ?? []) {
      L.push(`- helper ${h.helper} (defined at ${h.at}), ${h.sites} site(s):`);
      for (const o of h.options) L.push(`    returns ${o.name === null ? `the expression \`${o.expr}\`` : `\`${o.name}\``}${o.when ? ` when ${o.when}` : " always"}${o.env.length ? ` [reads ${o.env.join(", ")}]` : ""} (${o.at})`);
      L.push(...claimLine(h.helper));
    }
    const unread = sites.filter((s) => s.command === null && !s.helper);
    if (unread.length) {
      L.push(`- ${unread.length} site(s) no reading reaches yet:`);
      for (const s of unread) { L.push(`    ${s.file}:${s.line}`); L.push(...claimLine(`${s.file}:${s.line}`)); }
    }
    L.push("");
  }
  return `${L.join("\n")}\n`;
}

export function runBrokers(args) {
  const json = args.includes("--json");
  const onlyUnread = args.includes("--unread");
  const root = resolve(cliPath(args.find((a) => !a.startsWith("--")) ?? "."));
  const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const model = archModelForEnvelope(envelope, buildStackIndex(envelope, root), buildCrossingIndex(envelope), root);
  const brokers = model.nodes.filter((n) => n.kind === "broker");
  if (json) return { exitCode: 0, text: `${JSON.stringify(brokers.map(({ id, label, sublabel, carriers, commands, commandSites, commandHelpers, commandClaims }) => ({ id, label, sublabel, carriers, commands, commandSites, commandHelpers, commandClaims })), null, 2)}\n` };
  return { exitCode: 0, text: formatBrokers(brokers, onlyUnread) };
}
