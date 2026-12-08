// The Plan panel's items (2026-10-05, GUI brief M4): each planned item in the
// one ItemFrame — its chip and name, status and verdict pills, up to three
// bullets of typed chips from `plan check`'s structured facts, and the prose
// verdict folded ("Why realised · 14 files · 9 entry points").

import React from "react";
import { Check, Trash2, ArrowUpRight, ExternalLink, Undo2 } from "lucide-react";
import type { Plan, PlanFinding, PlanSection, StaleQuote, WriteCell } from "../../shared/plan_types";
import { planItemId } from "../../shared/plan_types";
import { groundingWords } from "../../shared/source_words";
import { planItemFacts } from "../../shared/plan_facts";
import { ItemFrame } from "../panels/ItemFrame";
import { Chip, Verdict } from "../panels/Chip";
import { sendPlanOp, promotePlanRule } from "../usePlanState";

const small: React.CSSProperties = { fontSize: "var(--fs-12)", color: "var(--text-muted)", lineHeight: 1.5 };

function Fold({ it, finding }: { it: any; finding?: PlanFinding }) {
  const changed = it.agreedAs
    ? Object.keys({ ...it, ...it.agreedAs }).filter((k) => k !== "status" && k !== "agreedAs" && k !== "agreedBy" && JSON.stringify(it[k]) !== JSON.stringify(it.agreedAs[k]))
    : [];
  return (
    <>
      {finding?.detail && <p data-plan-detail>{finding.detail}</p>}
      {finding?.missing?.length ? <p>missing on the real thread: {finding.missing.map((m) => `${m}${finding.missingWhy?.[m] ? ` (${finding.missingWhy[m]})` : ""}`).join("; ")}</p> : null}
      {finding?.suggestions?.length ? <p>did you mean: {finding.suggestions.join(", ")}</p> : null}
      {(it.source || it.groundedIn !== undefined) && (
        <p data-plan-grounded={it.groundedIn === null ? "inferred" : "quoted"}>
          {it.source ? `from ${it.source} · ` : ""}
          {it.groundedIn === null ? "inferred — not in the documents" : it.groundedIn ? `“${it.groundedIn}”` : ""}
        </p>
      )}
      {changed.length > 0 && (
        <p data-plan-change style={{ color: "var(--accent-warning)" }}>
          changed by an agent: {changed.map((k) => `${k}: ${JSON.stringify(it.agreedAs[k]) ?? "(absent)"} → ${JSON.stringify(it[k]) ?? "(absent)"}`).join("; ")}
        </p>
      )}
    </>
  );
}

/** What an agent changed in an agreed item: each field, as agreed and as
 *  proposed (or, in autonomous mode, as the agent agreed it). */
function AgentChange({ it, byAgent = false }: { it: any; byAgent?: boolean }) {
  const keys = Object.keys({ ...it, ...it.agreedAs }).filter((k) => k !== "status" && k !== "agreedAs" && k !== "agreedBy" && JSON.stringify(it[k]) !== JSON.stringify(it.agreedAs[k]));
  if (!keys.length) return null;
  const show = (v: unknown) => (v === undefined ? "(absent)" : typeof v === "string" ? v : JSON.stringify(v));
  return (
    <div data-plan-agent-change>
      {keys.slice(0, 4).map((k) => (
        <div key={k} className="vg-diff">
          <div className="vg-was"><small>{k} · as agreed</small>{show(it.agreedAs[k])}</div>
          <div className="vg-now"><small>{k} · {byAgent ? "agreed by the agent" : "proposed by an agent"}</small>{show(it[k])}</div>
        </div>
      ))}
    </div>
  );
}

export function PlanItem({ plan, section, it, finding, off, stale }: { plan: Plan; section: PlanSection; it: any; finding?: PlanFinding; off?: boolean;
  /** 2026-10-27: its quote is no longer in its sources (plan_grounding.ts) */
  stale?: StaleQuote }) {
  const id = planItemId(section, it);
  const view = planItemFacts(plan, section, it, finding);
  const facts = finding?.facts ?? view.facts;
  const numbers = finding?.numbers ?? view.numbers;
  const status = it.status as string;
  // 2026-12-08: the agent agreed it in autonomous mode; a person may still reject it
  const byAgent = status === "agreed" && it.agreedBy === "agent";
  const summary = finding
    ? [`Why ${finding.verdict === "not-built" ? "not built" : finding.verdict}`, ...Object.entries(numbers).map(([k, n]) => `${n} ${k}`)].join(" · ")
    : it.agreedAs || it.groundedIn !== undefined || it.source ? "Where it came from" : null;
  return (
    <ItemFrame
      data-plan-item={`${section}:${id}`} data-plan-status={status} data-plan-verdict={finding?.verdict}
      chip={view.chip} name={view.name} proposed={status === "proposed"}
      badges={<>
        {off && <span data-plan-off-objective title="What it serves shares no word with the objective — a word-match guess, not a verdict. Say how it serves the objective, or drop it."><Verdict v="guess" label="serves the objective?" /></span>}
        {stale && <span data-plan-stale-quote={stale.state} title={`It was drafted from "${stale.quote}", ${stale.state === "edited" ? "which was quoted before the item was reworded" : `which ${stale.state === "gone" ? `rested on ${groundingWords(stale.sources)}, now gone` : `is no longer in ${groundingWords(stale.sources)}`}`}. Draft it again, or say why it still stands.`}><Verdict v="drifted" label={stale.state === "gone" ? "source gone" : stale.state === "edited" ? "quote before edit" : "quote moved"} /></span>}
        <span data-plan-agreed-by={byAgent ? "agent" : undefined} title={byAgent ? "The agent agreed this in autonomous mode: nothing waits on you. Reject it to take it back, or edit it to make it yours." : undefined}>
          <Verdict v={status} label={status === "promoted" ? `promoted · ${it.constraintId}` : byAgent ? "agreed by the agent" : undefined} />
        </span>
        {finding && <Verdict v={finding.verdict} />}
      </>}
      facts={facts}
      details={summary ? { summary, body: <Fold it={it} finding={finding} /> } : null}
      // 2026-10-16 — an agent's change to an agreed item, above the fold: before / after
      children={(status === "proposed" || byAgent) && it.agreedAs ? <AgentChange it={it} byAgent={byAgent} /> : undefined}
      actions={<>
        {status === "proposed" && it.agreedAs && (
          <button className="vg-btn" data-plan-reject onClick={() => sendPlanOp({ op: "reject", section, id })} title="Reject the change — the agreed version comes back">
            <Undo2 size={12} strokeWidth={1.5} /> Reject change
          </button>
        )}
        {byAgent && (
          <button className="vg-btn" data-plan-reject onClick={() => sendPlanOp({ op: "reject", section, id })} title={it.agreedAs ? "Reject what the agent agreed: the version you agreed comes back" : "Reject what the agent agreed: it is dropped (kept on the record)"}>
            <Undo2 size={12} strokeWidth={1.5} /> Reject
          </button>
        )}
        {status === "proposed" && (
          <button className="vg-btn" data-tone="go" data-plan-agree onClick={() => sendPlanOp({ op: "agree", section, id })} title="Agree to this planned item">
            <Check size={12} strokeWidth={1.5} /> Agree
          </button>
        )}
        {status !== "promoted" && (
          <button className="vg-btn" data-plan-drop onClick={() => sendPlanOp({ op: "drop", section, id })} title="Drop it (kept on the record)">
            <Trash2 size={12} strokeWidth={1.5} /> Drop
          </button>
        )}
        {section === "policies" && status !== "promoted" && (
          <button className="vg-btn" data-plan-promote onClick={() => promotePlanRule(id)}
            title="Copy it into .vibegraph/constraints.json as a human-stated rule — checked by `check` and the hooks, and it may block">
            <ArrowUpRight size={12} strokeWidth={1.5} /> Promote
          </button>
        )}
        {section === "policies" && status === "promoted" && it.constraintId && (
          <Chip kind="rule" id={it.constraintId} label={`§ ${it.constraintId}`} />
        )}
        {finding?.entryPointId && (
          <button className="vg-btn" data-plan-open-thread onClick={() => document.dispatchEvent(new CustomEvent("vg-open-thread", { detail: { entryPointId: finding.entryPointId } }))}
            title="Open the real thread it matched">
            <ExternalLink size={12} strokeWidth={1.5} /> Thread
          </button>
        )}
      </>}
    />
  );
}

/** Who may write which zone (the plan), and who does (the code). */
export function WriteMatrix({ findings, matrix }: { findings: PlanFinding[]; matrix: WriteCell[] }) {
  if (!matrix.length) return null;
  const zones = [...new Set(matrix.map((c) => c.zone))];
  const who = [...new Set(matrix.map((c) => c.principal))];
  const cellOf = (p: string, z: string) => matrix.find((c) => c.principal === p && c.zone === z);
  const verdict = (z: string) => findings.find((f) => f.section === "stores" && f.id === `${z}:writers`);
  return (
    <div data-plan-write-matrix style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", fontSize: "var(--fs-12)" }}>
        <thead><tr><th />{zones.map((z) => (
          <th key={z} data-verdict={verdict(z)?.verdict} title={verdict(z)?.detail} style={{ textAlign: "left", padding: 4 }}>
            <Chip kind="zone" id={z} />{verdict(z) ? <> <Verdict v={verdict(z)!.verdict} /></> : null}
          </th>))}</tr></thead>
        <tbody>
          {who.map((p) => (
            <tr key={p}>
              <td style={{ padding: 4 }}><Chip kind="identity" id={p} /></td>
              {zones.map((z) => {
                const c = cellOf(p, z);
                const state = !c ? "" : c.writes.length ? (c.allowed ? "writes" : "violation") : "allowed";
                return (
                  <td key={z} data-write-cell={`${p}|${z}`} data-state={state || "none"} title={c?.writes.join("\n") || undefined} style={{ padding: 4 }}>
                    {state === "violation" ? <Verdict v="violated" label="writes — not allowed" /> : state === "writes" ? <Verdict v="pass" label={`writes (${c!.writes.length})`} /> : state === "allowed" ? <span style={small}>allowed</span> : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
