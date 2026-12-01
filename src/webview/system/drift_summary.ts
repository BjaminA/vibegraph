// What changed on the map since the groups were ratified, in a few words
// (arch_drift.ts's counts): the groups pill and its detail (ArchPanel.tsx).
// 2026-10-28: the line counted five kinds of change and printed "moved" for
// any other, so a project whose only change was two new entry points read
// "since ratified: moved", the reasons only in a tooltip. Pure.

import type { ArchDrift } from "../../shared/protocol";

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function driftSummary(d: ArchDrift): string {
  const parts = [
    d.unplaced.length ? `${d.unplaced.length} ungrouped` : "",
    d.deployAdded.length ? n(d.deployAdded.length, "new deploy unit") : "",
    d.plannedAdded.length ? `${d.plannedAdded.length} new planned` : "",
    d.emptied.length ? n(d.emptied.length, "empty group") : "",
    d.added.length && !d.unplaced.length ? `${d.added.length} new, all grouped by rule` : "",
    // entry points new since: they may land in boxes that already exist
    d.entriesAdded?.length && !d.added.length ? n(d.entriesAdded.length, "new entry point") : "",
    d.removed.length ? `${d.removed.length} gone` : "",
    d.staleNames?.length ? n(d.staleNames.length, "stale name") : "",
    d.labels?.length ? n(d.labels.length, "label the facts no longer support", "labels the facts no longer support") : "",
  ].filter(Boolean);
  return parts.join(" · ") || n(d.reasons.length, "change");
}
