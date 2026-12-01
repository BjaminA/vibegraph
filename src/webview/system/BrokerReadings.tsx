// M-BROKER.5 (2026-11-02): where the code does not show a broker's command
// name at the call, the helper that builds it, read from its returns (each
// name under its condition); the sites no reading reaches yet; and the
// readings proposed or agreed for them (`hands` claims, decided in the inbox).

import React from "react";
import type { ArchNodeRecord } from "../../shared/protocol";

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)" };
const chip = (tone: string): React.CSSProperties => ({ ...mono, color: tone, border: `1px solid color-mix(in oklab, ${tone} 45%, transparent)`, borderRadius: 4, padding: "0 4px", marginRight: 8 });

export function BrokerReadings({ node }: { node: ArchNodeRecord }) {
  const helpers = node.commandHelpers ?? [];
  const unread = (node.commandSites ?? []).filter((s) => s.command === null && !s.helper);
  const claims = node.commandClaims ?? [];
  if (!helpers.length && !unread.length) return null;
  const readings = (about: string) => claims.filter((k) => k.about === about).map((k) => (
    <div key={k.id} data-arch-broker-reading={k.id} data-status={k.stale ? "stale" : k.status} style={{ paddingLeft: 8 }}>
      <span style={chip(k.stale ? "var(--accent-warning)" : k.status === "ratified" ? "var(--accent-thread)" : "var(--text-muted)")}>{`${k.id} · ${k.stale ? "stale" : k.status === "ratified" ? `agreed${k.by ? ` by ${k.by}` : ""}` : "proposed"}`}</span>
      {`${k.name === "none" ? "hands it no command" : `hands it ${k.name}`}${k.when ? ` when ${k.when}` : ""}${k.ships ? ", where the code runs" : ""}`}
    </div>
  ));
  return (
    <div data-arch-broker-readings style={{ display: "grid", gap: 4, marginTop: 4 }}>
      {helpers.map((h) => (
        <div key={h.helper} data-arch-broker-helper={h.helper} style={{ display: "grid", gap: 2 }}>
          <div style={{ color: "var(--text-primary)" }}>{`Built by ${h.helper.split("/").pop()} for ${h.sites} site${h.sites === 1 ? "" : "s"}`}</div>
          {h.options.map((o, i) => (
            <div key={i} data-arch-broker-option={o.name ?? "expression"} style={{ ...mono, color: "var(--text-secondary)", paddingLeft: 8, overflowWrap: "anywhere" }}>
              {`${o.name ?? o.expr} ${o.when ? `when ${o.when}` : "always"}${o.env.length ? ` [${o.env.join(", ")}]` : ""}`}
            </div>
          ))}
          {readings(h.helper)}
        </div>
      ))}
      {unread.length ? (
        <div data-arch-broker-unread style={{ display: "grid", gap: 2 }}>
          <div style={{ color: "var(--text-primary)" }}>{`${unread.length} site${unread.length === 1 ? "" : "s"} no reading reaches yet`}</div>
          {unread.slice(0, 6).map((s) => (
            <div key={`${s.file}:${s.line}`} style={{ display: "grid", gap: 2 }}>
              <div style={{ ...mono, color: "var(--text-muted)", paddingLeft: 8 }}>{`${s.file}:${s.line}`}</div>
              {readings(`${s.file}:${s.line}`)}
            </div>
          ))}
          {unread.length > 6 ? <div style={{ color: "var(--text-muted)", paddingLeft: 8 }}>{`and ${unread.length - 6} more (\`vibegraph-knowledge brokers\`)`}</div> : null}
        </div>
      ) : null}
      <div style={{ color: "var(--text-muted)" }}>Which condition holds where the code runs is not in the code: /vibegraph-brokers has Claude read it and propose a reading, citing the lines; a person agrees in the inbox.</div>
    </div>
  );
}
