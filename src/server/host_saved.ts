// The host observation `vibegraph host` last saved (.vibegraph/host.json), read
// back by the readers that re-check stated state against it (2026-10-29, a
// field review: the architecture proposal was given the declared processes and
// never the observed ones, and a stated path through a stopped process stayed
// trusted). Never probed here: what a host runs is asked for by a person.

import * as fs from "fs";
import * as path from "path";
import { deployStarts, hostSummaryLines, type HostObservation } from "./host_observed.ts";
import type { InfraFact } from "./infra_manifests.ts";

export const HOST_FILE = path.join(".vibegraph", "host.json");

export function savedHostObservation(root: string): HostObservation | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, HOST_FILE), "utf-8")) as HostObservation;
    return raw && typeof raw.at === "string" && Array.isArray(raw.processes) && Array.isArray(raw.listeners) && Array.isArray(raw.sources) ? raw : null;
  } catch { return null; }
}

/** The proposal's lines about the saved observation, or null when none was saved. */
export function savedHostLines(root: string, facts: readonly InfraFact[]): string[] | null {
  const obs = savedHostObservation(root);
  return obs ? hostSummaryLines(obs, deployStarts(facts)) : null;
}
