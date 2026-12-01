// Every producer's findings for a project, in one format (src/shared/findings.ts):
// untrusted input reaching a sink (dataflow, cached beside the envelope), a
// server exposed beyond loopback and unguarded (exposure), and a route or tool
// no test reaches. The prompt hook reads this list for a routed thread before
// its contract; `vibegraph-knowledge findings` prints it.
import { resolve } from "node:path";
import { cachedDataflow } from "./dataflow_cache.mjs";
import { exposureFor } from "./cli/exposure.mjs";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fromDataflow, fromExposure, fromHost, fromKeyedState, fromRunsIn, fromUntested, fromZones } from "../src/shared/findings.ts";
import { dataZonesWithPlacement } from "../src/server/data_zones.ts";
import { fromMissingImports } from "../src/shared/findings.ts";
import { missingImports } from "../src/server/missing_imports.ts";
import { importGraph, workspacePackages } from "../src/server/import_graph.ts";
import { runsInFor } from "./cli/runs_in.mjs";
import { runsInFindings } from "../src/server/runs_in_findings.ts";
import { keyedStateFindings } from "../src/server/keyed_state.ts";
import { hostReport } from "./cli/host.mjs";
import { testReach } from "../src/shared/test_reach.ts";
import { loadEnvelope } from "./quality_check.mjs";
import { pipelineHere } from "./cli/pipeline.mjs";

export function projectFindings(env, absRoot) {
  const out = [];
  try { out.push(...fromDataflow(cachedDataflow(env, absRoot))); } catch { /* a producer that fails adds nothing */ }
  try { out.push(...fromExposure(exposureFor(absRoot, env), env.threads ?? [])); } catch { /* idem */ }
  try { out.push(...fromUntested(testReach(env.threads ?? [], env.entryPoints ?? []), env.entryPoints ?? [])); } catch { /* idem */ }
  try { out.push(...fromKeyedState(keyedStateFindings(env.files), env.threads ?? [])); } catch { /* idem */ }
  try { out.push(...fromRunsIn(runsInFindings(env.files, runsInFor(absRoot, env)), env.threads ?? [])); } catch { /* idem */ }
  try { out.push(...fromZones(dataZonesWithPlacement(absRoot, env).findings, env.threads ?? [])); } catch { /* idem */ }
  try {
    const programs = new Set((env.entryPoints ?? []).filter((e) => e.kind !== "test").map((e) => e.file));
    out.push(...fromMissingImports(missingImports(importGraph(env.files, workspacePackages(absRoot)), absRoot), env.threads ?? [], programs));
  } catch { /* idem */ }
  // what `host` last saw running, when it has been asked (never probed here)
  try {
    const p = join(absRoot, ".vibegraph", "host.json");
    if (existsSync(p)) { const obs = JSON.parse(readFileSync(p, "utf-8")); out.push(...fromHost(hostReport(absRoot, env, obs).findings, obs.at, env.threads ?? [])); }
  } catch { /* idem */ }
  return out;
}

export const FINDINGS_USAGE = `findings [<root>] [--json]     every open finding in one list: untrusted input reaching a sink, a server exposed
                                  and unguarded, a route or tool no test reaches (zero tokens; exit 1 on a high one)`;

export function runFindings(args) {
  const json = args.includes("--json");
  const root = resolve(args.find((a) => !a.startsWith("--")) ?? ".");
  const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const all = projectFindings(envelope, root);
  const rank = { high: 0, review: 1, info: 2 };
  all.sort((a, b) => rank[a.severity] - rank[b.severity] || a.id.localeCompare(b.id));
  const text = json ? `${JSON.stringify(all, null, 2)}\n` : [
    `# Findings (${all.length}: ${all.filter((f) => f.severity === "high").length} high, ${all.filter((f) => f.severity === "review").length} to review, ${all.filter((f) => f.severity === "info").length} info)`,
    "",
    ...all.flatMap((f) => [`- [${f.severity.toUpperCase()}] ${f.title} (${f.subject.file}${f.subject.line ? `:${f.subject.line}` : ""})`, ...f.evidence.map((e) => `  ${e}`), ...(f.suggestedRule ? [`  a rule that would keep it: ${f.suggestedRule}`] : [])]),
    "",
  ].join("\n");
  return { exitCode: all.some((f) => f.severity === "high") ? 1 : 0, text };
}
