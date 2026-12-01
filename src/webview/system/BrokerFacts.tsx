// M-BROKER (2026-11-02): a command broker in the architecture inspector. Each
// client that carries a command to it, with its wire (a web client and a gRPC
// client reach one service), the command names the code hands it, and the
// stated `broker-allows` rules about it with their live verdicts. What the
// service itself checks on the way is not in the code.

import React from "react";
import type { ArchNodeRecord } from "../../shared/protocol";
import { brokerIdFor } from "../../shared/arch_protocol";
import { useRulesState } from "../useRulesState";
import { BrokerReadings } from "./BrokerReadings";

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)" };
const TONE: Record<string, string> = { pass: "var(--accent-thread)", violated: "var(--accent-error)", unverifiable: "var(--accent-warning)" };

export function BrokerFacts({ node }: { node: ArchNodeRecord }) {
  const rules = useRulesState(true);
  const mine = rules.rules.flatMap((r) => r.checks
    .filter((c) => c.rule === "broker-allows")
    .filter(() => [r.constraint.check, ...(r.constraint.checks ?? [])].some((k) => k?.rule === "broker-allows" && "broker" in k && brokerIdFor(String(k.broker)) === node.id))
    .map((c) => ({ id: r.constraint.id, text: r.constraint.text, verdict: c.verdict, reason: c.reason })));
  return (
    <div data-arch-broker style={{ marginTop: 8, display: "grid", gap: 4 }}>
      <div style={{ color: "var(--text-primary)" }}>Carried by</div>
      {(node.carriers ?? []).map((c) => (
        <div key={c.tool} data-arch-broker-carrier={c.tool} data-runs-in={c.runsIn ?? ""} style={{ ...mono, color: "var(--text-secondary)", overflowWrap: "anywhere" }}>
          {`${c.tool} · ${c.wire}`}
          {c.placed && Object.keys(c.placed).length ? <span style={{ color: "var(--text-muted)" }}>{` · imported in ${Object.entries(c.placed).map(([w, n]) => `${n} ${w === "unplaced" ? "unplaced" : w}`).join(", ")}`}</span> : null}
          {c.commands === 0 ? <span style={{ color: "var(--text-muted)" }}> · no command seen through it</span> : null}
        </div>
      ))}
      <div style={{ color: "var(--text-primary)", marginTop: 4 }}>Commands the code hands it</div>
      <div data-arch-broker-commands style={{ ...mono, color: "var(--text-secondary)", overflowWrap: "anywhere" }}>{(node.commands ?? []).join(", ") || "none named"}</div>
      <BrokerReadings node={node} />
      <div style={{ color: "var(--text-primary)", marginTop: 4 }}>What may pass (stated rules)</div>
      {mine.length ? mine.map((m) => (
        <div key={m.id} data-arch-broker-rule={m.id} data-verdict={m.verdict} style={{ display: "grid", gap: 2 }}>
          <div><span style={{ ...mono, color: TONE[m.verdict], border: `1px solid color-mix(in oklab, ${TONE[m.verdict]} 45%, transparent)`, borderRadius: 4, padding: "0 4px", marginRight: 8 }}>{`${m.id} · ${m.verdict}`}</span>{m.text}</div>
          <div style={{ color: "var(--text-muted)", overflowWrap: "anywhere" }}>{m.reason}</div>
        </div>
      )) : <div data-arch-broker-norule style={{ color: "var(--text-muted)" }}>No rule says what it may be handed: state one with a `broker-allows` check (the Rules panel, or `constraints add`).</div>}
      <div style={{ color: "var(--text-muted)", marginTop: 4 }}>What the service itself checks on the way (who the caller is, what it permits) is not in this code.</div>
    </div>
  );
}
