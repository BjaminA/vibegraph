// A PLAN ITEM'S QUOTE, against its source now (2026-10-27, PLAN-M-PLANFLOW C2's
// follow-up: a roadmap stage already warns when what it rested on moved). A
// drafted item keeps the quote it was grounded in (`groundedIn`) and the
// sources that quote was found in (`groundedBy`, sources.ts ids). Each source
// is read again here, whole, from where it lives:
//
//   plan:description / plan:objective / scope:sN / brief:part:n  the stores (project_sources.ts)
//   doc:<project file>                                           the file itself
//   doc:the ratified Brief / the ratified architecture groups    those stores
//   spec:<tool>:<page>                                           the spec's saved page
//
// A quote in none of its sources now has MOVED (the text was edited, the
// scope line dropped); a source that no longer exists is GONE. What cannot be
// read again is not checked, and never called stale: a page handed over by
// URL, a file outside the project, the recent commit subjects (they change
// with every commit). Zero tokens; nothing is written.

import * as fs from "node:fs";
import * as path from "node:path";
import type { Plan, PlanSection, StaleQuote } from "../shared/plan_types.ts";
import { sectionItems, planItemId } from "../shared/plan_types.ts";
import { checkQuote, sourceSet } from "./sources.ts";
import { projectSources } from "./project_sources.ts";
import { listSpecs, readSources } from "./software_store.ts";
import { loadBrief, briefMarkdown } from "./brief_store.ts";
import { loadArchStore, ratifiedAt } from "./arch_store.ts";

const SECTIONS: PlanSection[] = ["processes", "boundaries", "stack", "threads", "policies", "stores", "principals", "flows", "modules"];
const MAX_BYTES = 2_000_000;
type Now = { text: string } | "gone" | null;

/** A project file a `doc:` id names, inside the root (else null: not ours to read). */
function projectFile(root: string, ref: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref) || /^\d+$/.test(ref)) return null;
  const abs = path.resolve(root, ref);
  const rel = path.relative(root, abs);
  return !rel || rel.startsWith("..") || path.isAbsolute(rel) ? null : abs;
}

function sourceNow(root: string, id: string, stored: () => Map<string, string>): Now {
  if (/^(plan:|scope:|brief:)/.test(id)) { const t = stored().get(id); return t ? { text: t } : "gone"; }
  // 2026-12-04 (plan feedback 10): `software:<tool>` (what an agent writes) is
  // every saved page of that tool's spec — a quote must be in one of them.
  // It was never read, so any quote under it passed.
  if (id.startsWith("software:")) {
    const spec = listSpecs(root).find((s) => s.tool === id.slice("software:".length));
    if (!spec) return "gone";
    const pages = readSources(root, spec).map((s) => s.text).filter((t): t is string => !!t);
    return pages.length ? { text: pages.join("\n\n\u0000\n\n") } : null;
  }
  if (id.startsWith("spec:")) {
    const [, tool, ...rest] = id.split(":");
    const ref = rest.join(":");
    const spec = listSpecs(root).find((s) => s.tool === tool);
    if (!spec) return "gone";
    const page = readSources(root, spec).find((s) => s.ref === ref);
    return page ? (page.text ? { text: page.text } : null) : "gone";
  }
  if (!id.startsWith("doc:")) return null;
  const ref = id.slice(4);
  if (ref === "recent commit subjects") return null;
  if (ref.startsWith("the ratified Brief")) { const lines = briefMarkdown(loadBrief(root).ratified); return lines.length ? { text: lines.join("\n") } : "gone"; }
  if (ref.startsWith("the ratified architecture groups")) {
    const store = loadArchStore(root);
    const groups = store.groups.filter((g) => g.label);
    return groups.length && ratifiedAt(store) ? { text: groups.map((g) => `- ${g.label}${g.note ? `: ${g.note}` : ""}`).join("\n") } : "gone";
  }
  const file = projectFile(root, ref);
  if (!file) return null;
  try {
    if (fs.statSync(file).size > MAX_BYTES) return null;
    return { text: fs.readFileSync(file, "utf-8") };
  } catch { return "gone"; }
}

/** Every live plan item whose quote has moved, or whose sources are all gone. */
export function staleQuotes(plan: Plan, root: string): StaleQuote[] {
  const out: StaleQuote[] = [];
  let storedMemo: Map<string, string> | null = null;
  // the description and objective of the plan being checked; the scope and the Brief from their stores
  const stored = () => (storedMemo ??= new Map([
    ...projectSources(root, { kinds: ["scope", "brief"] }).map((s) => [s.id, s.text] as [string, string]),
    ...(plan.description?.trim() ? [["plan:description", plan.description.trim()] as [string, string]] : []),
    ...(plan.objective?.trim() ? [["plan:objective", plan.objective.trim()] as [string, string]] : []),
  ]));
  const memo = new Map<string, Now>();
  const now = (id: string) => { if (!memo.has(id)) memo.set(id, sourceNow(root, id, stored)); return memo.get(id)!; };
  for (const section of SECTIONS) {
    for (const it of sectionItems(plan, section) as Array<{ status?: string; groundedIn?: string | null; groundedBy?: string[]; quoteBeforeEdit?: number }>) {
      if (it.status === "dropped" || typeof it.groundedIn !== "string" || !it.groundedIn.trim()) continue;
      // the item was reworded under its old quote (plan_ops.ts marks it)
      if (it.quoteBeforeEdit !== undefined) { out.push({ section, id: planItemId(section, it), quote: it.groundedIn, sources: it.groundedBy ?? [], state: "edited" }); continue; }
      if (!it.groundedBy?.length) continue;
      const read = it.groundedBy.map((id) => ({ id, n: now(id) }));
      const live = read.filter((r): r is { id: string; n: { text: string } } => !!r.n && r.n !== "gone");
      const item = { section, id: planItemId(section, it), quote: it.groundedIn, sources: it.groundedBy };
      if (live.length) {
        const set = sourceSet(live.map((r) => ({ id: r.id, kind: "doc" as const, standing: "document" as const, text: r.n.text })));
        if (!checkQuote(set, it.groundedIn, { min: 1 }).ok) out.push({ ...item, state: "moved" });
      } else if (read.every((r) => r.n === "gone")) out.push({ ...item, state: "gone" });
    }
  }
  return out;
}

/** The files and stores the plan's quotes rest on, by modification time (the reconcile memo's key). */
export function quotedKey(plan: Plan, root: string): string {
  const refs = new Set<string>();
  for (const s of SECTIONS) for (const it of sectionItems(plan, s) as Array<{ groundedBy?: string[] }>) for (const id of it.groundedBy ?? []) if (id.startsWith("doc:")) refs.add(id.slice(4));
  const at = (p: string | null) => { if (!p) return "-"; try { return String(fs.statSync(p).mtimeMs); } catch { return "x"; } };
  return [...refs].sort().map((r) => `${r}@${at(projectFile(root, r))}`).join("|");
}
