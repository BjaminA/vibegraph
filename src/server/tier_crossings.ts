// The http crossings the system tier joins on (scripts/build_system_tier.py,
// through scripts/effect_target.py): a call a crossing joined to a route here
// is a call into that route, not a trip to an unknown host. Only the fields
// the join reads, so the tier's input does not carry every crossing's notes.
import type { CrossingIndexRecord } from "../shared/protocol.ts";

export interface TierCrossing {
  entryPointId: string;
  file: string;
  nodeId: string;
  line?: number;
  confidence: string;
  /** the route entry points that serve the path */
  targets: string[];
}

export function tierCrossings(index: CrossingIndexRecord): TierCrossing[] {
  return index.all
    .filter((c) => (c.kind ?? "http") === "http")
    .map((c) => ({
      entryPointId: c.entryPointId, file: c.file, nodeId: c.nodeId,
      ...(c.line !== undefined ? { line: c.line } : {}),
      confidence: c.confidence, targets: c.targets.map((t) => t.entryPointId),
    }));
}
