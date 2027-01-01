// The untrusted-input report (src/server/dataflow.ts), cached beside the
// envelope and keyed on the IR itself: it changes only when some file's IR
// does. The pass costs ~1.4 s on a private production codebase; the prompt hook asks on every
// prompt that routes a thread, so it must not pay that each time.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildBudget, isOutOfTime } from "./build_budget.mjs";
import { cacheDirFor } from "./envelope_cache.mjs";
import { computeDataflow } from "../src/server/dataflow.ts";
import { ratifiedSpecRows } from "../src/server/software_store.ts";

// Bump when the PASS changes what it reports: the key below is the IR, so an
// upgraded tool on an unchanged project would otherwise keep the old report
// (2: guard-named calls guard, 2026-10-17; 3: sources by caller and sinks by
// role, with the ratified specs' rows in the key, 2026-10-23; 4: a URL whose
// origin is a name the caller does not reach is a fixed origin, 2026-10-23;
// 6: SQL text the reader read is checked at its holes, 2026-11-01).
const DATAFLOW_PASS = "6";

const findingKey = (f) => `${f.kind}|${f.sink.file}|${f.sink.fn}|${f.sink.text.split("(")[0]}|${f.source.what}`;

/** The hooks: record the session's untrusted-input findings at its first
 *  prompt; after an edit, an ADVISORY note naming each unguarded flow that
 *  was not there then (never blocking — it is a place to look). */
export function untrustedBaseline(env, absRoot, state) {
  if (state.dataflowBaseline) return;
  try { state.dataflowBaseline = cachedDataflow(env, absRoot).findings.map(findingKey); } catch { state.dataflowBaseline = []; }
}
/** Said when the hook's time was spent before this check could start. The
 *  session's record is left alone, so a later run still reports a new flow. */
const NOT_RUN = "The untrusted-input check was NOT run this time: this hook's time was already spent when it was due. That is not a pass: whether this edit lets untrusted input reach a dangerous sink is not known. The next edit VibeGraph checks tries it again; `vibegraph dataflow` runs it now, with no time limit.";

/** `budget` {deadline, now, onStage}: the hook's (cli/hook_budget.mjs); none, no limit. */
export function newUntrustedNote(env, absRoot, state, budget = {}) {
  if (!state.dataflowBaseline) return null;
  try { buildBudget(budget).check("untrusted input"); } catch (e) { if (isOutOfTime(e)) return NOT_RUN; throw e; }
  let report;
  try { report = cachedDataflow(env, absRoot); } catch { return null; }
  const seen = new Set(state.dataflowBaseline);
  const fresh = report.findings.filter((f) => f.severity === "high" && !seen.has(findingKey(f)));
  if (!fresh.length) return null;
  for (const f of fresh) state.dataflowBaseline.push(findingKey(f));
  return `New since the session began — untrusted input now reaches a dangerous sink with no check on the way (advisory; \`vibegraph-knowledge dataflow\` has the limits):\n${fresh.slice(0, 4).map((f) => `- ${f.kind} \`${f.sink.text.replace(/\s+/g, " ").slice(0, 90)}\` (${f.sink.file}${f.sink.line ? `:${f.sink.line}` : ""}) from ${f.source.what} via ${f.path.join(" → ")}`).join("\n")}`;
}

export function cachedDataflow(env, absRoot) {
  const rows = ratifiedSpecRows(absRoot);
  const h = createHash("sha1").update(`pass ${DATAFLOW_PASS}`);
  for (const f of Object.keys(env.files).sort()) h.update(f).update(JSON.stringify(env.files[f].nodes ?? [])).update(JSON.stringify(env.files[f].edges ?? []));
  h.update(JSON.stringify((env.entryPoints ?? []).map((e) => [e.id, e.kind, e.framework ?? null, e.metadata ?? null])));
  h.update(JSON.stringify([...rows.sinks, ...rows.callers].map((r) => [r.id, r.role ?? r.caller, String(r.callee ?? ""), r.arg ?? null])));
  const key = h.digest("hex");
  const file = join(cacheDirFor(absRoot), "dataflow.json");
  try {
    const c = JSON.parse(readFileSync(file, "utf-8"));
    if (c.key === key) return c.report;
  } catch { /* build */ }
  const report = computeDataflow({ ...env, rows });
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ key, report }));
  } catch { /* only slower */ }
  return report;
}
