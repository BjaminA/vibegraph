// The plan scope as text (2026-10-27, PLAN-M-PLANFLOW C1): one page for the
// CLI's `plan scope show`, MCP `vibegraph_plan_scope` and the export's
// plan-scope.md, and the compact block a hooked Claude Code session is sent.

import { scopeState, SCOPE_KINDS, SCOPE_KIND_WORDS, type PlanScope, type ScopeLine } from "../shared/plan_scope_types.ts";

const status = (l: ScopeLine) => (l.status === "agreed" ? `agreed${l.who ? ` by ${l.who}` : ""}${l.via ? ` (${l.via})` : ""}` : `PROPOSED by ${l.by === "model" ? "the drafting model" : l.by}`);
const basis = (l: ScopeLine) => (l.cites.length ? `cites ${l.cites.join(", ")}` : l.by === "person" ? "a person's own line" : "INFERRED: cites nothing it was shown");

/** The whole scope, as a page: where it stands, then each live line by kind. */
export function formatScopeMd(scope: PlanScope | null): string {
  const s = scopeState(scope);
  const out = ["# Plan scope", "",
    "> What this work builds (IN), what it does not (OUT), what DONE means and what it ASSUMES. A person agrees each line; a roadmap is drafted only from an agreed scope (.vibegraph/plan-scope.json).", ""];
  if (!scope || !s.live) return [...out, "No plan scope yet: draft it in the viewer's roadmap panel or with `vibegraph-knowledge plan scope draft` (one model call), or add lines with `plan scope add <kind> \"<text>\"`.", ""].join("\n");
  out.push(`**${s.state === "agreed" ? "Agreed" : "Not agreed yet"}**: ${s.agreed} agreed, ${s.proposed} waiting${s.stale ? `, ${s.stale} stale` : ""}.${s.blocks ? ` ${s.blocks}.` : ""}`, "");
  for (const k of SCOPE_KINDS) {
    const lines = scope.lines.filter((l) => l.kind === k && l.status !== "dropped");
    if (!lines.length) continue;
    out.push(`## ${SCOPE_KIND_WORDS[k][0].toUpperCase()}${SCOPE_KIND_WORDS[k].slice(1)}`, "");
    for (const l of lines) {
      out.push(`- **${l.id}** ${l.text}  `, `  _${status(l)}; ${basis(l)}${l.plan?.length ? `; about ${l.plan.join(", ")}` : ""}${l.stale?.length ? `; **STALE**: ${(l.staleWhy ?? l.stale).slice(0, 2).join("; ")}` : ""}_`);
    }
    out.push("");
  }
  if (scope.drafted) out.push(`Last drafted by ${scope.drafted.model} on ${scope.drafted.at.slice(0, 10)}${scope.drafted.refused.length ? `; its gate refused ${scope.drafted.refused.length} item(s)` : ""}${scope.drafted.omitted.length ? `; it left out: ${scope.drafted.omitted.slice(0, 4).join("; ")}` : ""}.`, "");
  return out.join("\n");
}

/** The AGREED lines, compact, for a hooked session; null when none. */
export function scopeContextBlock(scope: PlanScope | null): string | null {
  const agreed = (scope?.lines ?? []).filter((l) => l.status === "agreed");
  if (!agreed.length) return null;
  const by = (k: ScopeLine["kind"]) => agreed.filter((l) => l.kind === k).map((l) => l.text);
  const parts = SCOPE_KINDS.map((k) => [k, by(k)] as const).filter(([, t]) => t.length).map(([k, t]) => `${k.toUpperCase()}: ${t.join("; ")}`);
  return `Agreed plan scope (.vibegraph/plan-scope.json; a person agreed each line, keep the work inside it): ${parts.join(" | ")}`;
}
