// THE PLAN, for sharing (2026-12-04, plan feedback 13: "I wrote a stand-up
// summary of the plan by hand", and `.vibegraph/` is often git-ignored, so the
// plan lives on one machine). `plan export --md|--html --out <file>` writes one
// page a team reads in a pull request: the objective, a line per process, the
// boundaries, each thread as arrows, the rules and the open questions, every
// item with its status, and with `plan check`'s verdict when one is given.
// Built from one list of sections, rendered as Markdown or as self-contained
// HTML. Zero tokens; the page says it is a plan, not the code.

import type { Plan, PlanReconcile, PlanSection } from "../shared/plan_types.ts";
import { aboutIds, stepPlace } from "../shared/plan_types.ts";
import { PLAN_BANNER } from "./plan_render.ts";

type Row = string[];
interface Section { title: string; head?: Row; rows: Row[]; list?: boolean }

const live = <T extends { status?: string }>(xs: T[]) => xs.filter((x) => x.status !== "dropped");

export function planSections(plan: Plan, rec?: PlanReconcile | null): Section[] {
  const verdict = (s: PlanSection, id: string) => rec?.findings.find((f) => f.section === s && f.id === id)?.verdict ?? "";
  const withCode = !!rec;
  const out: Section[] = [];
  const procs = live(plan.processes);
  if (procs.length) out.push({
    title: "Processes",
    head: ["Process", "What it is", "Kind", "Code at", "Runs on", "Status", ...(withCode ? ["In the code"] : [])],
    rows: procs.map((p) => [p.id, p.label, p.kind, p.at ?? (p.at === null ? "not decided" : ""), p.host ?? "", p.status, ...(withCode ? [verdict("processes", p.id)] : [])]),
  });
  const stores = live(plan.stores ?? []);
  if (stores.length) out.push({ title: "Stores", head: ["Store", "Kind", "Reached through", "Status"], rows: stores.map((s) => [s.label ?? s.id, s.kind, s.reachedThrough.join(", "), s.status]) });
  const tools = live(plan.stack);
  if (tools.length) out.push({
    title: "Stack",
    head: ["Tool", "Role", "Used by", "Why", "Status", ...(withCode ? ["In the code"] : [])],
    rows: tools.map((t) => [t.tool, t.role, (rec?.findings.find((f) => f.section === "stack" && f.id === t.tool)?.usedBy ?? t.usedBy ?? []).join(", "), t.why ?? "", t.status, ...(withCode ? [verdict("stack", t.tool)] : [])]),
  });
  const bounds = live(plan.boundaries);
  if (bounds.length) out.push({ title: "Boundaries", list: true, rows: bounds.map((b) => [`${b.id}: ${b.from} → ${b.to}${b.zone ? `/${b.zone}` : ""}${b.protocol ? ` (${b.protocol})` : ""}${b.carries?.length ? `, carries ${b.carries.join(", ")}` : ""} — ${b.status}`]) });
  const threads = live(plan.threads);
  if (threads.length) out.push({
    title: "Threads (primary steps)", list: true,
    rows: threads.map((t) => [`${t.id}${t.process ? ` (on ${t.process})` : ""}: ${t.primary.map((s) => { const at = stepPlace(s); return at ? `${at.text} [at ${at.at}]` : s; }).join(" → ")} — ${t.status}${withCode ? `, ${verdict("threads", t.id)}` : ""}`]),
  });
  const pols = live(plan.policies);
  if (pols.length) out.push({ title: "Planned rules (advice until promoted)", head: ["Rule", "Why", "About", "Status"], rows: pols.map((p) => [`${p.id}: ${p.text}`, p.why, aboutIds(p).join(", ") || "whole project", p.status]) });
  if (plan.open.length) out.push({ title: "Open questions", list: true, rows: plan.open.map((q) => [`${q.id}: ${q.text}${aboutIds(q).length ? ` (about ${aboutIds(q).join(", ")})` : ""}`]) });
  return out;
}

const mdCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

export function planExportMd(plan: Plan, rec: PlanReconcile | null, now: Date = new Date()): string {
  const out = [`# Plan: ${plan.objective}`, "", `_Revision ${plan.revision}, exported ${now.toISOString().slice(0, 10)}. ${PLAN_BANNER}_`, ""];
  for (const s of planSections(plan, rec)) {
    out.push(`## ${s.title}`, "");
    if (s.list) for (const r of s.rows) out.push(`- ${r[0]}`);
    else {
      out.push(`| ${s.head!.map(mdCell).join(" | ")} |`, `| ${s.head!.map(() => "---").join(" | ")} |`);
      for (const r of s.rows) out.push(`| ${r.map(mdCell).join(" | ")} |`);
    }
    out.push("");
  }
  return `${out.join("\n").trimEnd()}\n`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function planExportHtml(plan: Plan, rec: PlanReconcile | null, now: Date = new Date()): string {
  const body = planSections(plan, rec).map((s) => `<h2>${esc(s.title)}</h2>\n${s.list
    ? `<ul>${s.rows.map((r) => `<li>${esc(r[0])}</li>`).join("")}</ul>`
    : `<table><thead><tr>${s.head!.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${s.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`}`).join("\n");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Plan: ${esc(plan.objective)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:960px;margin:32px auto;padding:0 16px;color:#1f2328}table{border-collapse:collapse;width:100%;margin-bottom:16px}th,td{border:1px solid #d0d7de;padding:4px 8px;text-align:left;vertical-align:top}th{background:#f6f8fa}.note{color:#59636e}</style>
</head><body>
<h1>Plan: ${esc(plan.objective)}</h1>
<p class="note">Revision ${plan.revision}, exported ${now.toISOString().slice(0, 10)}. ${esc(PLAN_BANNER)}</p>
${body}
</body></html>
`;
}
