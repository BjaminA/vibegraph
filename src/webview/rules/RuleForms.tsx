// Changing a rule's words from its card (2026-12-28; before, a card offered
// only Ratify and Remove). Two ways, one form open at a time:
//   Edit                    the person's own words, applied at once and kept
//                           in the rule's history (rules_server.ts `edit`)
//   Ask Claude to rewrite   the person says what should change; one model call
//                           proposes new words, shown before / after to accept,
//                           reject or revise again (rule_rewrite.ts)

import React from "react";
import { Check, Sparkles } from "lucide-react";
import { bridge, type ExtensionMessage } from "../types";
import { sendRuleEdit, sendRuleRewrite } from "../useRulesState";
import { useGuiTask, type GuiTask } from "../tasks/guiTasks";
import { WorkingCard } from "../tasks/WorkingCard";
import { joinWhy, splitWhy } from "../../shared/rule_readable";

/** The rewrite running now, on whichever rule, or null. */
export function useRuleRewriting(): GuiTask | null {
  const t = useGuiTask("rule-rewrite");
  return t?.state === "running" ? t : null;
}

function useMessage(type: string, onPayload: (p: any) => void): void {
  const latest = React.useRef(onPayload);
  latest.current = onPayload;
  React.useEffect(() => {
    const h = (m: ExtensionMessage) => {
      const x = m as unknown as { type: string; payload?: unknown };
      if (x.type === type) latest.current(x.payload ?? {});
    };
    bridge.onMessage(h);
    return () => bridge.removeListener(h);
  }, [type]);
}

const onKeys = (submit: () => void, close: () => void) => (e: React.KeyboardEvent) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
  // Escape closes the form, not the panel around it
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
};

export function RuleEditForm({ id, text, checked, onClose }: { id: string; text: string; checked: boolean; onClose: () => void }) {
  const [start] = React.useState(() => splitWhy(text));
  const [statement, setStatement] = React.useState(start.statement);
  const [reason, setReason] = React.useState(start.why ?? "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  useMessage("rules-state", (p) => {
    if (!saving || p.answers?.op !== "edit" || p.answers?.id !== id) return;
    setSaving(false);
    if (p.error) setError(p.error); else onClose();
  });
  const can = !saving && !!statement.trim() && joinWhy(statement, reason) !== text;
  const save = () => { if (!can) return; setSaving(true); setError(null); sendRuleEdit(id, statement, reason); };
  return (
    <div className="vg-item-form" data-rule-edit-form={id} onKeyDown={onKeys(save, onClose)}>
      <label>Rule<textarea data-rule-edit-text autoFocus rows={4} value={statement} onChange={(e) => setStatement(e.target.value)} /></label>
      <label>Why<textarea data-rule-edit-why rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {checked && <p>Its automatic check stays as it is: only the words change here.</p>}
      {error && <p role="alert" data-rule-edit-error>{error}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="vg-btn" data-tone="go" data-rule-edit-save disabled={!can} onClick={save}><Check size={12} strokeWidth={1.5} /> {saving ? "Saving…" : "Save"}</button>
        <button type="button" className="vg-btn" data-tone="no" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

/** What the person wants changed. It closes when the rewrite lands, and keeps their words when it fails. */
export function RuleRewriteForm({ id, pid, onClose }: { id: string; pid?: string; onClose: () => void }) {
  const [guidance, setGuidance] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const running = useRuleRewriting();
  useMessage("rule-rewrite-result", (p) => {
    if (!sent || p.id !== id) return;
    setSent(false);
    if (p.ok) onClose(); else setError(p.error ?? "failed");
  });
  const can = !sent && !running && !!guidance.trim();
  const ask = () => { if (!can) return; setSent(true); setError(null); sendRuleRewrite(id, guidance, pid); };
  // a revision's progress shows on its rule's card (RuleRewriteStatus); here, one line
  if (sent) return <div className="vg-item-form">{pid ? <p role="status">Claude is revising this. It stays here until the next attempt replaces it.</p> : <Working id={id} task={running} />}</div>;
  return (
    <div className="vg-item-form" data-rule-rewrite-form={pid ? `${id}:${pid}` : id} onKeyDown={onKeys(ask, onClose)}>
      <label>{pid ? "What is still wrong with it?" : "What should change?"}
        <textarea data-rule-rewrite-text autoFocus rows={3} maxLength={2000} value={guidance} onChange={(e) => setGuidance(e.target.value)}
          placeholder="e.g. new colours are fine, as long as they are hex values" />
      </label>
      <p>One model call. The rule stays as it is until you accept the new words{pid ? "; the next attempt replaces this one" : ""}.</p>
      {error && <p role="alert" data-rule-rewrite-error>{error}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="vg-btn" data-tone="go" data-rule-rewrite-send disabled={!can} onClick={ask}><Sparkles size={12} strokeWidth={1.5} /> {pid ? "Revise" : "Rewrite"}</button>
        <button type="button" className="vg-btn" data-tone="no" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function Working({ id, task }: { id: string; task: GuiTask | null }) {
  return <WorkingCard data-rule-rewriting={id} title={task?.label ?? `Rewriting rule ${id}`} startedAt={task?.startedAt} steps={task?.steps ?? []}
    note="It carries on if you close this panel; the new words wait under Awaiting you." />;
}

/** The rewrite of this rule, as a panel opened again (or another form) finds it: working, or why it failed. */
export function RuleRewriteStatus({ id }: { id: string }) {
  const task = useGuiTask("rule-rewrite");
  if (!task || task.subject !== id || task.state === "done") return null;
  return (
    <div className="vg-item-form">
      {task.state === "running" ? <Working id={id} task={task} /> : <p role="alert" data-rule-rewrite-failed={id}>The last rewrite failed: {task.error}</p>}
    </div>
  );
}
