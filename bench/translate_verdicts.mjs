// h017 (2026-11-20, a recorded deviation): the third output for every
// translated rule, computed by VibeGraph on the host in ONE envelope load. On
// fastmcp a single `constraints add --dry-run` took about 2.5 minutes and more
// than 6 GB, so the session could not dry-run 81 rules. The steps are the add
// path's own, in its order: validateConstraintInput, then irrelevantCheck for an
// agent's check, then checkStatedRules with the parse failures, as `check` runs it.
//   node --experimental-strip-types bench/translate_verdicts.mjs <VibeGraph> <tree> <out dir>
import fs from "node:fs";
const [vg, tree, outDir] = process.argv.slice(2);
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { validateConstraintInput } = await import(vg + "/src/server/constraint_store.ts");
const { irrelevantCheck, roleOfTool } = await import(vg + "/src/server/check_relevance.ts");
const { checkStatedRules } = await import(vg + "/src/server/constraint_report.ts");
const rules = Object.fromEntries(JSON.parse(fs.readFileSync(`${outDir}/rules.json`, "utf8")).map((r) => [r.id, r]));
const lines = fs.readFileSync(`${outDir}/translations.jsonl`, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const rows = [], toRun = [];
for (const t of lines) {
  const row = { id: t.id, expressible: t.expressible, kind: t.kind ?? null };
  if (!t.check) { rows.push({ ...row, verdict: null, note: "no check" }); continue; }
  const v = validateConstraintInput({ kind: "invariant", text: rules[t.id]?.rule ?? t.id, scope: { all: true }, check: t.check });
  if (!v.ok) { rows.push({ ...row, verdict: "refused", note: v.error.slice(0, 300) }); continue; }
  const off = v.value.check ? irrelevantCheck(v.value.check, [v.value.text], roleOfTool) : null;
  if (off) { rows.push({ ...row, verdict: "dropped", note: String(off).slice(0, 300) }); continue; }
  toRun.push({ ...v.value, id: t.id, source: "agent", createdAt: "" });
  rows.push(row);
}
const t0 = Date.now();
const loaded = loadEnvelope(tree, undefined, pipelineHere(tree), { cache: true });
const report = checkStatedRules({ envelope: loaded.envelope, root: loaded.absRoot, parseErrors: loaded.parseErrors, constraints: toRun });
const by = Object.fromEntries(report.results.map((r) => [r.id, r]));
for (const row of rows) {
  const r = by[row.id];
  if (r) Object.assign(row, { verdict: r.verdict, reason: r.reason.slice(0, 400), offenders: r.offenders.slice(0, 10).map((o) => (typeof o === "string" ? o : `${o.file ?? ""}:${o.node ?? ""}`)), offenderCount: r.offenders.length });
}
fs.writeFileSync(`${outDir}/verdicts_host.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
process.stdout.write(`${rows.length} rules, ${toRun.length} checks run, ${Math.round((Date.now() - t0) / 1000)} s\n`);
