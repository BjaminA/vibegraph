// The end of a run as chips (2026-10-26, from field use: a good self-report in
// prose was hard to scan at the moment a person decides, and every claim in it
// was then re-checked by hand). Each chip says where it comes from: VERIFIED
// (VibeGraph checked it: the files, the stated rules, a file said unchanged),
// CLAIMED (only the session says so: tests, a compiler), CONTRADICTED
// (VibeGraph saw otherwise; both are shown). A choice can become a planned
// rule; a rule the run left uncheckable comes with checks that read now.
// Every action is a person's press.

import React, { useState } from "react";
import { Check, X, FilePlus2, FilePen, FileX2, Lightbulb, ArrowUpRight, MessageSquare, Unlock, ShieldQuestion, CircleDashed } from "lucide-react";
import { bridge, type ExtensionMessage } from "../types";
import type { HookedRun } from "../../shared/hooked_run_wire";
import type { ClaimSource, RunImpact, CheckCandidate } from "../../shared/run_summary_wire";
import { FileLink } from "./Timeline";

const mono = "var(--font-mono)";
const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.5 };
const head: React.CSSProperties = { fontSize: "var(--fs-12)", fontWeight: 600, marginBottom: 4 };
const ico = { size: 12, strokeWidth: 1.5 } as const;

const ACCENT: Record<ClaimSource, string | null> = { verified: "var(--accent-thread)", claimed: null, contradicted: "var(--accent-error)" };
const chip = (source: ClaimSource | "neutral"): React.CSSProperties => {
  const accent = source === "neutral" ? null : ACCENT[source];
  return {
    display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 999, fontSize: "var(--fs-11)", fontFamily: mono,
    border: `1px ${source === "claimed" ? "dashed" : "solid"} ${accent ? `color-mix(in oklab, ${accent} 45%, transparent)` : "var(--border-edge)"}`,
    background: accent ? `color-mix(in oklab, ${accent} 10%, transparent)` : "transparent",
    color: accent ?? "var(--text-secondary)", maxWidth: "100%",
  };
};
const src = (s: ClaimSource) => <span data-hooked-claim-source={s} style={{ opacity: 0.75, fontFamily: "var(--font-ui)" }}>{s}</span>;
const btn: React.CSSProperties = { background: "none", border: "1px solid var(--border-edge)", borderRadius: 4, padding: "4px 8px", cursor: "pointer", color: "var(--text-secondary)", fontSize: "var(--fs-11)", display: "inline-flex", gap: 4, alignItems: "center" };

/** Post a person's step and show the next reply that answers it (a plan or rules state with a message or an error). */
function useStep(): [string | null, (msg: Record<string, unknown>, replyType: "plan-state" | "rules-state") => void] {
  const [said, setSaid] = useState<string | null>(null);
  const send = (msg: Record<string, unknown>, replyType: "plan-state" | "rules-state") => {
    setSaid("…");
    const on = (m: ExtensionMessage) => {
      const x = m as unknown as { type: string; payload?: { message?: string; error?: string } };
      if (x.type !== replyType || (!x.payload?.message && !x.payload?.error)) return;
      setSaid(x.payload.error ? `refused: ${x.payload.error}` : x.payload.message ?? "done");
      bridge.removeListener(on);
    };
    bridge.onMessage(on);
    bridge.postMessage(msg as never);
  };
  return [said, send];
}

/** A rule's text must be one sentence: the choice's first. */
const oneSentence = (t: string) => (t.split(/(?<=[.!?])\s/)[0] ?? t).replace(/\s+/g, " ").slice(0, 200);
const discuss = (stage: string) => document.dispatchEvent(new CustomEvent("vg-roadmap-discuss", { detail: { stage } }));

function Choice({ text, why, run }: { text: string; why?: string; run: HookedRun }) {
  const [said, send] = useStep();
  return (
    <details data-hooked-choice style={{ ...chip("neutral"), display: "block", borderRadius: 8, padding: 8 }}>
      <summary style={{ cursor: "pointer", display: "flex", gap: 4, alignItems: "center" }}><Lightbulb {...ico} />{text}</summary>
      {why && <div style={{ ...small, marginTop: 4 }}>why: {why}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" data-hooked-choice-rule style={btn} title="Add it to the plan as a proposed rule; you agree it in the Plan panel"
          onClick={() => send({ type: "plan-op", payload: { ops: [{ op: "add", section: "policies", item: { text: oneSentence(text), why: why ? why.slice(0, 400) : `a choice the Agent Manager run ${run.id} made` } }] } }, "plan-state")}>
          <ArrowUpRight {...ico} />Make it a rule
        </button>
        {run.stage && <button type="button" data-hooked-choice-discuss style={btn} onClick={() => discuss(run.stage!)}><MessageSquare {...ico} />Discuss</button>}
        {said && <span style={small}>{said}</span>}
      </div>
    </details>
  );
}

function Candidate({ c, rule }: { c: CheckCandidate; rule: string }) {
  const [said, send] = useStep();
  const use = () => rule.startsWith("plan:")
    ? send({ type: "plan-op", payload: { ops: [{ op: "update", section: "policies", id: rule.slice(5), fields: { check: c.check } }] } }, "plan-state")
    : send({ type: "rules-op", payload: { op: "set-check", id: rule, check: c.check, why: "a check that reads against what the Agent Manager run built" } }, "rules-state");
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span style={chip("verified")}><Check {...ico} />{c.described} {src("verified")}</span>
      <button type="button" data-hooked-use-check style={btn} title="It passes against the code now; use it as the rule's check" onClick={use}>Use this check</button>
      {said && <span style={small}>{said}</span>}
    </div>
  );
}

function Impact({ i }: { i: RunImpact }) {
  if (i.kind === "unblocks") return <span data-hooked-impact="unblocks" style={chip("neutral")}><Unlock {...ico} />{i.text}</span>;
  return (
    <div data-hooked-impact="rule-uncheckable" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={chip("contradicted")}><ShieldQuestion {...ico} />{i.text}</span>
      {i.candidates?.length
        ? <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingLeft: 16 }}>{i.candidates.map((c, k) => <Candidate key={k} c={c} rule={i.rule!} />)}</div>
        : <span style={{ ...small, paddingLeft: 16 }}>No check VibeGraph could find reads and passes here; edit the rule's check by hand.</span>}
    </div>
  );
}

const FILE_ICON = { new: FilePlus2, edited: FilePen, deleted: FileX2 } as const;

export function RunSummaryChips({ run }: { run: HookedRun }) {
  const s = run.summary;
  if (!s) return null;
  const row: React.CSSProperties = { display: "flex", gap: 4, flexWrap: "wrap" };
  return (
    <div data-hooked-summary={s.parsed ? "parsed" : "none"} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {!s.parsed && s.error && <span data-hooked-summary-error style={small}>{s.error}.</span>}
      <div data-hooked-files>
        <div style={head}>Files</div>
        <div style={row}>
          {s.files.map((f) => {
            const Icon = FILE_ICON[f.change];
            return (
              <span key={f.path} data-hooked-file={f.path} data-hooked-claim={f.source} title={f.note} style={chip(f.source)}>
                <Icon {...ico} />{f.change} <FileLink file={f.path} /> {f.change !== "deleted" && `+${f.plus} −${f.minus}`} {src(f.source)}
              </span>
            );
          })}
          {!s.files.length && <span style={small}>No file changed.</span>}
        </div>
      </div>
      <div data-hooked-gates>
        <div style={head}>Checks</div>
        <div style={row}>
          {s.gates.map((g, i) => (
            <span key={i} data-hooked-gate={g.name} data-hooked-claim={g.source} title={[g.command && `command: ${g.command}`, g.note].filter(Boolean).join("\n") || undefined} style={chip(g.source)}>
              {g.ok === true ? <Check {...ico} /> : g.ok === false ? <X {...ico} /> : <CircleDashed {...ico} />}{g.name}: {g.result} {src(g.source)}
            </span>
          ))}
        </div>
        {s.gates.some((g) => g.source === "claimed") && <div style={{ ...small, marginTop: 4 }}>Claimed checks were run by the session; VibeGraph does not run the project's tests at the gate.</div>}
      </div>
      {s.choices.length > 0 && (
        <div data-hooked-choices>
          <div style={head}>Choices the session made</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>{s.choices.map((c, i) => <Choice key={i} text={c.text} why={c.why} run={run} />)}</div>
        </div>
      )}
      {s.impact.length > 0 && (
        <div data-hooked-impact-list>
          <div style={head}>What it changed in the plan</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{s.impact.map((i, k) => <Impact key={k} i={i} />)}</div>
        </div>
      )}
      {s.notDone.length > 0 && (
        <div data-hooked-not-done>
          <div style={head}>Not done</div>
          <div style={row}>
            {s.notDone.map((n, i) => (
              <span key={i} style={chip("neutral")}>{n.text}{n.stage && <button type="button" onClick={() => discuss(n.stage!)} style={{ ...btn, padding: "0 4px", border: "none", textDecoration: "underline dotted" }}>{n.stage}</button>}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
