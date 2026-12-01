// A hooked run's closing summary, checked (2026-10-26, from field use: a stage
// ended with a good self-report in prose, every claim of which a reviewer then
// re-checked by hand: the files, the untouched dependency files, the rules,
// the tests). The session ends with a fenced `vg-run-summary` block
// (hooked_framing.ts asks for it); this reads it and sets each claim beside
// what VibeGraph saw: the files from the snapshot comparison, the stated
// rules from its own check, a file said to be unchanged against the snapshot.
// Tests and compilers stay CLAIMED: running them is executing the project,
// which VibeGraph does only under a consent floor, never at a gate.

import type { HookedRunChange, HookedRunCheckRow } from "../shared/hooked_run_wire.ts";
import type { RunFileChip, RunGateChip, RunSummaryView, RunChoice, RunNotDone } from "../shared/run_summary_wire.ts";

export const SUMMARY_FENCE = "vg-run-summary";
const MAX_ITEMS = 40;

interface Block {
  files: Array<{ path: string; change?: string }>;
  gates: Array<{ name: string; command?: string; result: string; ok?: boolean }>;
  unchanged: string[];
  choices: RunChoice[];
  notDone: RunNotDone[];
}

const s = (v: unknown, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : []);

/** The last `vg-run-summary` block in the session's text, read leniently. */
export function parseSummaryBlock(text: string | null | undefined): { block?: Block; error?: string } {
  if (!text) return { error: "the session ended without a closing text" };
  const all = [...text.matchAll(new RegExp("```" + SUMMARY_FENCE + "\\s*\\n([\\s\\S]*?)```", "g"))];
  if (!all.length) return { error: "the session wrote no summary block; its own account is below" };
  let raw: any;
  try { raw = JSON.parse(all.at(-1)![1]); } catch (e: any) { return { error: `the summary block is not JSON (${String(e?.message ?? e).slice(0, 80)})` }; }
  if (!raw || typeof raw !== "object") return { error: "the summary block is not an object" };
  return {
    block: {
      files: list(raw.files).map((f: any) => ({ path: s(f?.path, 400), change: s(f?.change, 20) })).filter((f: { path: string }) => f.path),
      gates: list(raw.gates).map((g: any) => ({ name: s(g?.name, 80), command: s(g?.command, 300) || undefined, result: s(g?.result, 200), ok: typeof g?.ok === "boolean" ? g.ok : undefined })).filter((g: { name: string }) => g.name),
      unchanged: list(raw.unchanged).map((u: unknown) => s(u, 400)).filter(Boolean),
      choices: list(raw.choices).map((c: any) => ({ text: s(c?.text), ...(s(c?.why) ? { why: s(c.why) } : {}) })).filter((c: RunChoice) => c.text),
      notDone: list(raw.notDone).map((c: any) => ({ text: s(c?.text), ...(s(c?.stage, 80) ? { stage: s(c.stage, 80) } : {}) })).filter((c: RunNotDone) => c.text),
    },
  };
}

/** Lines a diff adds and removes (its own +/- lines, headers excluded). */
export function diffCounts(diff: string): { plus: number; minus: number } {
  let plus = 0, minus = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++") || l.startsWith("---")) continue;
    if (l.startsWith("+")) plus++;
    else if (l.startsWith("-")) minus++;
  }
  return { plus, minus };
}

const CHANGE: Record<HookedRunChange["status"], RunFileChip["change"]> = { added: "new", modified: "edited", deleted: "deleted" };
const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "");

/** The summary as chips: files and gates, each verified, claimed or contradicted. */
export function summaryView(text: string | null | undefined, changes: HookedRunChange[], check: { rows: HookedRunCheckRow[]; introduced: string[] } | undefined): RunSummaryView {
  const p = parseSummaryBlock(text);
  const b = p.block;
  const claimed = new Map((b?.files ?? []).map((f) => [norm(f.path), f]));
  const files: RunFileChip[] = changes.map((c) => {
    const d = c.diff.startsWith("(") ? { plus: 0, minus: 0 } : diffCounts(c.diff);
    const said = claimed.get(norm(c.file));
    const change = CHANGE[c.status];
    const note = !b ? undefined : !said ? "not in the session's summary" : said.change && said.change !== change ? `the summary says ${said.change}` : undefined;
    return { path: c.file, change, ...d, source: "verified", ...(note ? { note } : {}) };
  });
  const seen = new Set(changes.map((c) => norm(c.file)));
  for (const [path, f] of claimed) {
    if (!seen.has(path)) files.push({ path, change: (["new", "edited", "deleted"].includes(f.change ?? "") ? f.change : "edited") as RunFileChip["change"], plus: 0, minus: 0, source: "contradicted", note: "the summary lists it; the file did not change" });
  }
  const gates: RunGateChip[] = [];
  if (check) {
    const broken = check.introduced.length;
    gates.push({
      name: "stated rules", result: broken ? `${broken} newly violated` : `${check.rows.length} checked, none newly broken`,
      ok: broken === 0, source: "verified", ...(broken ? { note: check.introduced.slice(0, 3).join("; ") } : {}),
    });
  }
  for (const u of b?.unchanged ?? []) {
    const c = changes.find((x) => norm(x.file) === norm(u));
    gates.push(c
      ? { name: `${u} unchanged`, result: `it changed (${c.status})`, ok: false, source: "contradicted", note: "the summary says unchanged; the snapshot comparison says otherwise" }
      : { name: `${u} unchanged`, result: "unchanged", ok: true, source: "verified" });
  }
  for (const g of b?.gates ?? []) {
    // the session's own word on the rules, against VibeGraph's check
    if (check && /\b(rules?|vibegraph check|check)\b/i.test(g.name)) {
      const ours = check.introduced.length === 0;
      if (g.ok !== undefined && g.ok !== ours) {
        gates.push({ name: g.name, command: g.command, result: g.result, ok: false, source: "contradicted", note: `VibeGraph: ${ours ? "none newly broken" : `${check.introduced.length} newly violated`}` });
      }
      continue;
    }
    gates.push({ name: g.name, ...(g.command ? { command: g.command } : {}), result: g.result || (g.ok ? "passed" : "not said"), ok: g.ok ?? null, source: "claimed" });
  }
  return { parsed: !!b, ...(p.error ? { error: p.error } : {}), files, gates, choices: b?.choices ?? [], notDone: b?.notDone ?? [], impact: [] };
}
