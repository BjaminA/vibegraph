// What the project itself holds that a person stated or ratified, as sources a
// draft may quote (2026-10-27, PLAN-M-PLANFLOW C2, the registry in sources.ts):
// the description and the objective, the AGREED plan scope lines, the
// RATIFIED Brief's lines. A proposed scope line or an unratified Brief is not
// a source: what nobody agreed grounds nothing.

import type { Source } from "./sources.ts";
import { descriptionSource } from "./sources.ts";
import { loadPlan } from "./plan_store.ts";
import { loadScope } from "./plan_scope_store.ts";
import { loadBrief } from "./brief_store.ts";

export function projectSources(root: string, opts: { description?: string; kinds?: ReadonlyArray<Source["kind"]> } = {}): Source[] {
  const out: Source[] = [];
  let plan = null;
  try { plan = loadPlan(root); } catch { plan = null; }
  const description = (opts.description ?? plan?.description ?? "").trim();
  if (description) out.push(descriptionSource(description));
  if (plan?.objective?.trim()) out.push({ id: "plan:objective", kind: "objective", standing: "stated", text: plan.objective.trim() });
  try {
    for (const l of loadScope(root)?.lines ?? []) {
      if (l.status === "agreed") out.push({ id: `scope:${l.id}`, kind: "scope", standing: l.by === "person" ? "stated" : "ratified", text: l.text, ...(l.who ? { by: l.who } : {}) });
    }
  } catch { /* no scope */ }
  try {
    const r = loadBrief(root).ratified;
    for (const part of ["function", "method", "feature"] as const) {
      (r?.spec?.[part] ?? []).forEach((l, i) => out.push({ id: `brief:${part}:${i + 1}`, kind: "brief", standing: "ratified", text: l.text, ...(r?.by ? { by: r.by } : {}) }));
    }
  } catch { /* no brief */ }
  return opts.kinds ? out.filter((s) => opts.kinds!.includes(s.kind)) : out;
}
