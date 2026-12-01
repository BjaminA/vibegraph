// `runs-in [<root>] [--json]` (2026-10-28): where each file runs, the browser,
// the server or both (src/server/runs_in.ts), with why, each thread's places,
// and what that makes checkable (src/server/runs_in_findings.ts). Zero tokens.
// Exit 0; the findings are review items, read by `findings` too.
import { resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { placementWhy, threadRunsIn } from "../../src/server/runs_in.ts";
import { runsInForProject } from "../../src/server/runs_in_project.ts";
import { runsInFindings } from "../../src/server/runs_in_findings.ts";

export const RUNS_IN_USAGE = `runs-in [<root>] [--json]      where each file runs: the browser, the server or both, read from "use client" /
                                  "use server", server-only imports, the Next.js conventions and the imports from
                                  there; each thread's places, and a server-only module imported from the browser,
                                  a server variable read there, a public secret (zero tokens)`;

/** The placement for a root, with its workspace packages resolved. */
export function runsInFor(root, envelope) {
  return runsInForProject(root, envelope);
}

export function formatRunsInMd(r, envelope) {
  const by = (w) => Object.entries(r.byFile).filter(([, p]) => p.where === w).map(([f]) => f);
  const findings = runsInFindings(envelope.files, r);
  const threads = (envelope.threads ?? []).filter((t) => t.entryPointId).map((t) => [t.entryPointId, threadRunsIn(t, r.byFile)]).filter(([, w]) => w);
  const list = (files, side) => files.length ? files.map((f) => `- \`${f}\`: ${side ? placementWhy(r, f, side) : `browser: ${placementWhy(r, f, "browser")}; server: ${placementWhy(r, f, "server")}`}`) : ["None."];
  return [
    "# Where the code runs (derived: a place to look, not a verdict)",
    "",
    `${by("browser").length} file(s) run in the browser, ${by("server").length} on the server, ${by("both").length} in both; ${r.unplaced.length} JS/TS file(s) nothing places.`,
    "",
    "What this cannot see:",
    ...r.limits.map((l) => `- ${l}`),
    "",
    `## Findings (${findings.length})`,
    "",
    ...(findings.length ? findings.flatMap((f) => [`- [${f.severity}] ${f.title} (\`${f.file}${f.line ? `:${f.line}` : ""}\`)`, ...f.evidence.map((e) => `  - ${e}`)]) : ["None matched."]),
    "",
    `## In the browser (${by("browser").length})`, "", ...list(by("browser"), "browser"), "",
    `## In both (${by("both").length})`, "", ...list(by("both"), null), "",
    `## On the server (${by("server").length})`, "", ...list(by("server"), "server"), "",
    `## Threads by place (${threads.length})`, "",
    ...(threads.length ? threads.map(([id, w]) => `- \`${id}\`: ${w}`) : ["None."]),
    "",
    ...(r.unplaced.length ? [`## Not placed (${r.unplaced.length})`, "", ...r.unplaced.slice(0, 40).map((f) => `- \`${f}\``), ...(r.unplaced.length > 40 ? [`- … ${r.unplaced.length - 40} more`] : []), ""] : []),
  ].join("\n");
}

export function runRunsIn(args) {
  const json = args.includes("--json");
  const root = resolve(args.find((a) => !a.startsWith("--")) ?? ".");
  const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const r = runsInFor(root, envelope);
  if (json) {
    const threads = Object.fromEntries((envelope.threads ?? []).filter((t) => t.entryPointId).map((t) => [t.entryPointId, threadRunsIn(t, r.byFile)]).filter(([, w]) => w));
    return { exitCode: 0, text: `${JSON.stringify({ ...r, threads, findings: runsInFindings(envelope.files, r) }, null, 2)}\n` };
  }
  return { exitCode: 0, text: formatRunsInMd(r, envelope) };
}
