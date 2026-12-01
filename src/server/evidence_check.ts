// EVIDENCE BEFORE TOKENS (2026-11-03, M-DECLARED.2). A field review on a
// Python research platform: `architecture --propose` and `brief codebase` each
// spent a model call on a prompt that had 0 trusted documents, 0 data zones and
// 2 deployment facts, and drafted a system that was true but said nothing. A
// step that spends tokens first counts what it will be given; when all three
// are that thin it says so, names the zero-token step that would supply each,
// and stops. A person may go ahead anyway (`--anyway`); a model may not.

import { trustedDocFiles } from "./doc_trust.ts";
import { dataZonesForProject } from "./data_zones.ts";
import { readInfraManifests } from "./infra_manifests.ts";
import { hostSchedules } from "./schedules.ts";

export interface Evidence { documents: number; zones: number; deployment: number }

/** The review's bar: every one of the three missing or nearly so. */
export const THIN = { documents: 0, zones: 0, deploymentBelow: 3 };

/** What a token-spending step will be given, counted. */
export function evidenceOf(root: string, env: unknown, deployment?: number): Evidence {
  let zones = 0;
  try { const z = dataZonesForProject(root, env as never); zones = z.files.length + z.tables.length; } catch { /* no zones read: 0 */ }
  // an agreed schedule the host shows counts; a committed one is already a fact
  return { documents: trustedDocFiles(root).length, zones, deployment: (deployment ?? readInfraManifests(root).facts.length) + hostSchedules(root) };
}

/** null when there is enough to draft from; else what to say, step by step. */
export function evidenceShort(e: Evidence): string[] | null {
  if (e.documents > THIN.documents || e.zones > THIN.zones || e.deployment >= THIN.deploymentBelow) return null;
  return [
    `Stopped before spending tokens: the model would draft from almost nothing (${e.documents} trusted document(s), ${e.zones} data zone(s), ${e.deployment} deployment fact(s)).`,
    "Each of these is zero tokens and gives it more to go on:",
    "  - documents: `vibegraph sources` lists the ones it could read; a person trusts them (`sources trust --tracked` takes every committed one)",
    "  - data: `vibegraph data-zones` says what it sees and what it cannot; `vibegraph io-effects gaps` names the reads and writes no catalogue entry covers",
    "  - what runs where: `vibegraph host` reads this machine; `vibegraph schedule snapshot` reads cron and the other schedulers",
    "A person can draft anyway with --anyway (it spends tokens on a thin prompt).",
  ];
}
